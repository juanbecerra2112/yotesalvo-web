const functions = require("firebase-functions");
const admin = require("firebase-admin");

/**
 * Cloud Function que se dispara al actualizar un servicio.
 * Si el conductor asignado cambia, envía una notificación push vía FCM.
 */
exports.notifyDriverOnAssignment = functions.firestore
  .document("services/{serviceId}")
  .onUpdate(async (change, context) => {
    const dataBefore = change.before.data();
    const dataAfter = change.after.data();

    const oldDriverId = dataBefore.driverId;
    const newDriverId = dataAfter.driverId;

    // Condición: Se ha asignado un nuevo conductor (diferente al anterior y no nulo)
    if (newDriverId && newDriverId !== oldDriverId) {
      try {
        // Obtener el documento del conductor para extraer su token de notificación
        const driverSnap = await admin.firestore().doc(`drivers/${newDriverId}`).get();
        const fcmToken = driverSnap.data()?.fcmToken;

        if (fcmToken) {
          const message = {
            notification: {
              title: "🚕 Nuevo Servicio Asignado",
              body: "Se te ha asignado un nuevo servicio. Toca para ver los detalles.",
            },
            token: fcmToken,
            // Datos adicionales para que la app pueda abrir el servicio específico
            data: {
              serviceId: context.params.serviceId,
            }
          };

          // Envío de la notificación
          await admin.messaging().send(message);
          console.log(`Notificación push enviada correctamente al conductor: ${newDriverId}`);
        } else {
          console.error(`Error: El conductor ${newDriverId} no tiene un fcmToken registrado.`);
        }
      } catch (error) {
        console.error("Error al procesar notifyDriverOnAssignment:", error);
      }
    }

    return null;
  });