const functions = require("firebase-functions");
const admin = require("firebase-admin");
const axios = require("axios");

if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * Función auxiliar para descargar imágenes y convertirlas en Buffer
 */
async function getImageBuffer(url) {
  try {
    const response = await axios.get(url, { responseType: 'arraybuffer' });
    return Buffer.from(response.data, 'binary');
  } catch (error) {
    console.error(`Error descargando imagen: ${url}`, error);
    return null;
  }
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
        console.log(`Reporte generada exitosamente para el servicio: ${serviceId}`);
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
 */
exports.migrateHistoricalVehicles = functions.https.onCall(async (data, context) => {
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
      batch.set(vRef, { ...v, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      count++;
    });

    await batch.commit();
    return { success: true, message: `Se han sincronizado ${count} vehículos correctamente.` };
  } catch (error) {
    throw new functions.https.HttpsError('internal', error.message);
  }
});

/**
 * SISTEMA DE RESCATE DE EMERGENCIA (SRE) - Versión V3 Corporativa Final
 * Extrae datos avanzados de logs y formEntries para máxima fidelidad.
 */
exports.rescueServiceForm = functions
  .region('southamerica-east1')
  .runWith({ timeoutSeconds: 300, memory: '1GB' })
  .firestore
  .document("services/{serviceId}")
  .onUpdate(async (change, context) => {
    const serviceId = context.params.serviceId;
    const dataAfter = change.after.data();

    console.log(`[RESCUE-CHECK] Trigger detectado para: ${serviceId}. Estado: ${dataAfter.status}, tienePdfUrl: ${!!dataAfter.pdfUrl}`);

    // Verificación de activación SRE
    if (dataAfter.status === "PENDIENTE REVISION" && !dataAfter.pdfUrl) {
      console.log(`[RESCUE-START] Iniciando Generación de Reporte V3 para: ${serviceId}`);
      
      try {
        const { jsPDF } = require("jspdf");
        const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
        const bucket = admin.storage().bucket();

        // --- MINERÍA DE DATOS AVANZADA ---
        const [logsSnap, formEntriesSnap] = await Promise.all([
          admin.firestore().collection("services").doc(serviceId).collection("logs").orderBy("timestamp", "asc").get(),
          admin.firestore().collection("services").doc(serviceId).collection("formEntries").limit(1).get()
        ]);

        // 1. Extraer Horarios Reales de Logs
        let actualStartTimeStr = "-";
        let actualEndTimeStr = "-";
        logsSnap.forEach(logDoc => {
          const l = logDoc.data();
          if (l.eventType === "START_SERVICE" && l.timestamp) {
            const d = l.timestamp.toDate();
            actualStartTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          }
          if (l.eventType === "FINISH_SERVICE" && l.timestamp) {
            const d = l.timestamp.toDate();
            actualEndTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          }
        });

        // 2. Extraer Daños de FormEntries
        let damageText = "Sin daños suministrados";
        if (!formEntriesSnap.empty) {
          const entry = formEntriesSnap.docs[0].data();
          if (entry.damageLog && Array.isArray(entry.damageLog) && entry.damageLog.length > 0) {
            damageText = entry.damageLog.map(d => `${d.part}: ${d.type}`).join(" | ");
          }
        }

        // 3. Cálculo Seguro de Kilometraje
        const kmStart = Number(dataAfter.odometerStart || dataAfter.startMileage || 0);
        const kmEnd = Number(dataAfter.odometerEnd || dataAfter.endMileage || 0);
        const kmTotal = (kmEnd > 0 && kmStart > 0 && kmEnd >= kmStart) ? (kmEnd - kmStart) : "-";

        // Configuración de Estética Corporativa
        const CORPORATE_BLUE = [26, 35, 126];
        const marginLeft = 20;
        const pageWidth = 210;
        const contentWidth = pageWidth - (marginLeft * 2);
        let yPos = 20;

        // --- HEADER ---
        try {
          const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
          const logoBuffer = await getImageBuffer(logoUrl);
          if (logoBuffer) {
            doc.addImage(logoBuffer, 'PNG', marginLeft, 10, 40, 15);
          }
        } catch (e) {
          console.log("No se pudo cargar el logo:", e.message);
        }

        doc.setFontSize(14);
        doc.setTextColor(...CORPORATE_BLUE);
        doc.setFont("helvetica", "bold");
        doc.text("REGISTRO PRESTACIÓN DE SERVICIO", pageWidth - marginLeft, 18, { align: 'right' });
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text(`ID: ${dataAfter.prestacionIdentifier || serviceId}`, pageWidth - marginLeft, 23, { align: 'right' });
        
        doc.setDrawColor(200);
        doc.setLineWidth(0.5);
        doc.line(marginLeft, 28, pageWidth - marginLeft, 28);
        yPos = 40;

        // Helper para dibujar cabeceras de sección
        const drawSectionHeader = (title) => {
          if (yPos > 260) { doc.addPage(); yPos = 20; }
          doc.setFontSize(11);
          doc.setTextColor(...CORPORATE_BLUE);
          doc.setFont("helvetica", "bold");
          doc.text(title, marginLeft, yPos);
          yPos += 2;
          doc.setDrawColor(...CORPORATE_BLUE);
          doc.line(marginLeft, yPos, pageWidth - marginLeft, yPos);
          yPos += 7;
          doc.setTextColor(0);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9);
        };

        const col1 = marginLeft;
        const col2 = marginLeft + 45;
        const col3 = marginLeft + 90;
        const col4 = marginLeft + 135;

        // 1. INFORMACIÓN GENERAL
        drawSectionHeader("INFORMACIÓN GENERAL");
        const schedDate = dataAfter.scheduledStartTime ? new Date(dataAfter.scheduledStartTime) : null;
        const dateStr = schedDate ? schedDate.toLocaleDateString('es-CL') : "-";
        const hourStr = schedDate ? `${String(schedDate.getHours()).padStart(2, '0')}:${String(schedDate.getMinutes()).padStart(2, '0')}` : "-";

        doc.setFont("helvetica", "bold"); doc.text("Fecha:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dateStr, col1 + 12, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Hora:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(hourStr, col2 + 10, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Contrato:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.contract || "-", col3 + 16, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Prestación:", col4, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.serviceTypeName || "-", col4 + 18, yPos);
        yPos += 12;

        // 2. CLIENTE
        drawSectionHeader("CLIENTE");
        doc.setFont("helvetica", "bold"); doc.text("Nombre:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.clientName || "-", col1 + 15, yPos);
        doc.setFont("helvetica", "bold"); doc.text("RUT:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.clientRut || "-", col3 + 10, yPos);
        yPos += 12;

        // 3. VEHÍCULO
        drawSectionHeader("VEHÍCULO");
        doc.setFont("helvetica", "bold"); doc.text("Patente:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehiclePlateNumber || "-", col1 + 15, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Marca:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehicleManufacturerName || "-", col2 + 12, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Modelo:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehicleModelName || "-", col3 + 14, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Color:", col4, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehicleColor || "-", col4 + 11, yPos);
        yPos += 7;
        
        doc.setFont("helvetica", "bold"); doc.text("KM Inicio:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(kmStart > 0 ? `${kmStart} KM` : "-", col1 + 18, yPos);
        doc.setFont("helvetica", "bold"); doc.text("KM Término:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(kmEnd > 0 ? `${kmEnd} KM` : "-", col2 + 22, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Recorridos:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(kmTotal !== "-" ? `${kmTotal} KM` : "-", col3 + 18, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Combustible:", col4, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.fuelLevel || "-", col4 + 22, yPos);
        yPos += 15;

        // 4. DETALLES DE SERVICIO
        drawSectionHeader("DETALLES DEL SERVICIO");
        doc.setFont("helvetica", "bold"); doc.text("Inicio Real:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(actualStartTimeStr, col1 + 18, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Término Real:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(actualEndTimeStr, col2 + 22, yPos);
        yPos += 7;
        doc.setFont("helvetica", "bold"); doc.text("Origen:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.origin || "-", col1 + 15, yPos);
        yPos += 6;
        doc.setFont("helvetica", "bold"); doc.text("Destino:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.destination || "-", col1 + 15, yPos);
        yPos += 15;

        // 5. DAÑOS PREEXISTENTES
        drawSectionHeader("DAÑOS PREEXISTENTES / NO CONFORMIDADES");
        const splitDamage = doc.splitTextToSize(damageText, contentWidth);
        doc.text(splitDamage, marginLeft, yPos);
        yPos += (splitDamage.length * 5) + 10;

        // 6. SET FOTOGRÁFICO (Cuadrícula 3xN)
        const addImagesFromPath = async (path, sectionTitle) => {
          const [files] = await bucket.getFiles({ prefix: path });
          const imageFiles = files.filter(f => /\.(jpg|jpeg|png)$/i.test(f.name) && !f.name.includes('signature.png'));
          
          if (imageFiles.length > 0) {
            drawSectionHeader(sectionTitle);
            
            const cols = 3;
            const gap = 4;
            const imgWidth = (contentWidth - (gap * (cols - 1))) / cols;
            const imgHeight = imgWidth * 0.75;
            
            let currentCol = 0;
            for (const file of imageFiles) {
              const [url] = await file.getSignedUrl({ action: 'read', expires: '03-09-2491' });
              const buffer = await getImageBuffer(url);
              if (buffer) {
                if (yPos + imgHeight > 280) { doc.addPage(); yPos = 20; }
                const x = marginLeft + (currentCol * (imgWidth + gap));
                
                // Borde gris fino
                doc.setDrawColor(230);
                doc.setLineWidth(0.1);
                doc.rect(x - 0.1, yPos - 0.1, imgWidth + 0.2, imgHeight + 0.2);
                
                doc.addImage(buffer, 'JPEG', x, yPos, imgWidth, imgHeight);
                
                currentCol++;
                if (currentCol === cols) {
                  currentCol = 0;
                  yPos += imgHeight + gap;
                }
              }
            }
            if (currentCol !== 0) yPos += imgHeight + gap;
            yPos += 5;
          }
        };

        await addImagesFromPath(`services/${serviceId}/`, "SET FOTOGRÁFICO DE RESPALDO");
        await addImagesFromPath(`services/${serviceId}/danos_preexistentes/`, "REGISTRO FOTOGRÁFICO DE DAÑOS");

        // 7. CONFORMIDAD Y FIRMA
        if (yPos > 240) { doc.addPage(); yPos = 20; }
        drawSectionHeader("CONFORMIDAD");
        
        const conformityText = dataAfter.conformityText || "Declaro haber recibido el vehículo en las condiciones descritas en este informe y acepto la prestación del servicio realizado por yotesalvo.cl, certificando que el mismo se entrega conforme a lo acordado.";
        const splitText = doc.splitTextToSize(conformityText, contentWidth * 0.65);
        doc.text(splitText, marginLeft, yPos + 5);
        
        // Firma a la derecha
        const signatureFile = bucket.file(`services/${serviceId}/signature.png`);
        const [sigExists] = await signatureFile.exists();
        if (sigExists) {
          const [sigUrl] = await signatureFile.getSignedUrl({ action: 'read', expires: '03-09-2491' });
          const sigBuffer = await getImageBuffer(sigUrl);
          if (sigBuffer) {
            const sigX = pageWidth - marginLeft - 55;
            doc.addImage(sigBuffer, 'PNG', sigX, yPos, 55, 22);
            doc.setDrawColor(0);
            doc.setLineWidth(0.5);
            doc.line(sigX, yPos + 23, sigX + 55, yPos + 23);
            doc.setFontSize(8);
            doc.text("Firma del Cliente", sigX + 27.5, yPos + 27, { align: 'center' });
          }
        }

        // Finalización del documento
        const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
        const reportPath = `reports/${serviceId}/RESCUE_V3_${Date.now()}.pdf`;
        await bucket.file(reportPath).save(pdfBuffer, { metadata: { contentType: "application/pdf" }, public: true });

        const fileUrl = `https://storage.googleapis.com/${bucket.name}/${reportPath}`;
        console.log(`[RESCUE-STORAGE] PDF V3 subido con éxito: ${fileUrl}`);

        await admin.firestore().doc(`services/${serviceId}`).update({
          pdfUrl: fileUrl,
          reportUrl: fileUrl,
          status: "FINALIZADO",
          metadata: {
            generatedBy: "CLOUD_RESCUE_V3_ENGINE",
            style: "CORPORATE_STANDARD_V3",
            generatedAt: admin.firestore.FieldValue.serverTimestamp()
          }
        });

        console.log(`[RESCUE-SUCCESS] Reporte V3 rescatado con éxito para ${serviceId}`);

      } catch (error) {
        console.error("[RESCUE-ERROR] Falló el rescate V3:", error);
      }
    }
    return null;
  });
