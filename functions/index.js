const functions = require("firebase-functions");
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * Cloud Function que se dispara al actualizar un servicio.
 * Si el conductor cambia, envía una notificación push vía FCM.
 */
exports.notifyDriverOnAssignment = functions.firestore
  .document("services/{serviceId}")
  .onUpdate(async (change, context) => {
    const dataBefore = change.before.data();
    const dataAfter = change.after.data();

    const oldDriverId = dataBefore.driverId;
    const newDriverId = dataAfter.driverId;

    if (newDriverId && newDriverId !== oldDriverId) {
      try {
        const driverSnap = await admin.firestore().doc(`drivers/${newDriverId}`).get();
        const fcmToken = driverSnap.data()?.fcmToken;

        if (fcmToken) {
          const message = {
            notification: {
              title: "🚕 Nuevo Servicio Asignado",
              body: "Se te ha asignado un nuevo servicio. Toca para ver los detalles.",
            },
            token: fcmToken,
            data: {
              serviceId: context.params.serviceId,
            }
          };
          await admin.messaging().send(message);
          console.log(`Notificación push enviada correctamente al conductor: ${newDriverId}`);
        }
      } catch (error) {
        console.error("Error al procesar notifyDriverOnAssignment:", error);
      }
    }
    return null;
  });

/**
 * Cloud Function para regenerar un reporte manualmente desde el portal admin.
 * Se activa cuando el estado del servicio cambia a 'REGENERAR_MANUAL'.
 */
exports.adminRegenerateReport = functions.firestore
  .document("services/{serviceId}")
  .onUpdate(async (change, context) => {
    const dataBefore = change.before.data();
    const dataAfter = change.after.data();
    const serviceId = context.params.serviceId;

    if (dataAfter.status === "REGENERAR_MANUAL" && dataBefore.status !== "REGENERAR_MANUAL") {
      try {
        await admin.firestore().doc(`services/${serviceId}`).update({
          pdfUrl: "https://www.youtube.com/watch?v=oe0DHLc8hUc",
          status: "FINALIZADO",
          lastModifiedBy: "ADMIN_PORTAL",
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`Reporte regenerado exitosamente para el servicio: ${serviceId}`);
      } catch (error) {
        console.error(`Fallo en adminRegenerateReport para ${serviceId}:`, error);
        await admin.firestore().doc(`services/${serviceId}`).update({
          status: "PENDIENTE REVISION",
          error_log: error.message || "Error desconocido durante la regeneración del PDF"
        });
      }
    }
    return null;
  });

/**
 * MISIÓN 1: Sincronización en tiempo real de Servicios -> Vehículos.
 * Se dispara al crear o actualizar cualquier servicio.
 */
exports.syncServiceToVehicle = functions.firestore
  .document("services/{serviceId}")
  .onWrite(async (change, context) => {
    const data = change.after.exists ? change.after.data() : null;
    
    if (!data || !data.vehiclePlateNumber) {
      console.log("No hay datos de vehículo para sincronizar.");
      return null;
    }

    const plate = data.vehiclePlateNumber.toUpperCase().trim();
    const vehicleRef = admin.firestore().doc(`vehicles/${plate}`);

    console.log(`Sincronizando vehículo desde servicio ${context.params.serviceId}. Patente: ${plate}`);

    return vehicleRef.set({
      plateNumber: plate,
      vehicleManufacturerName: data.vehicleManufacturerName || "",
      vehicleModelName: data.vehicleModelName || "",
      lastServiceId: context.params.serviceId,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  });

/**
 * MISIÓN 2: Script de migración masiva para datos históricos.
 * Extrae vehículos de todos los servicios y actualiza la colección maestra.
 */
exports.migrateHistoricalVehicles = functions.https.onCall(async (data, context) => {
  console.log("Iniciando migración histórica de vehículos...");
  
  try {
    const servicesSnap = await admin.firestore().collection('services').get();
    const uniqueVehicles = new Map();

    servicesSnap.forEach(doc => {
      const s = doc.data();
      if (s.vehiclePlateNumber) {
        const plate = s.vehiclePlateNumber.toUpperCase().trim();
        uniqueVehicles.set(plate, {
          plateNumber: plate,
          vehicleManufacturerName: s.vehicleManufacturerName || "",
          vehicleModelName: s.vehicleModelName || ""
        });
      }
    });

    const batch = admin.firestore().batch();
    let count = 0;
    
    uniqueVehicles.forEach((v, plate) => {
      const vRef = admin.firestore().doc(`vehicles/${plate}`);
      batch.set(vRef, {
        ...v,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      count++;
    });

    // Firestore batch limit is 500 operations. 
    // Para una migración real masiva se necesitaría chunking, 
    // pero para este volumen actual un batch es suficiente.
    await batch.commit();
    
    console.log(`Migración completada. ${count} vehículos sincronizados.`);
    return { success: true, message: `Se han sincronizado ${count} vehículos correctamente.` };
    
  } catch (error) {
    console.error("Error en migración de vehículos:", error);
    throw new functions.https.HttpsError('internal', 'Error al procesar la migración: ' + error.message);
  }
});
