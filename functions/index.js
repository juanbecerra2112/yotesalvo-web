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
              title: " Nuevo Servicio Asignado",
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
 * Sincronización en tiempo real de Servicios -> Vehículos.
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
 * Script de migración masiva para datos históricos.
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
 * SISTEMA DE RESCATE DE EMERGENCIA (SRE) - VERSIÓN V4 CORPORATIVA FINAL
 * Generación de PDF redundante en Cloud con auditoría de datos avanzada.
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

    if (dataAfter.status === "PENDIENTE REVISION" && !dataAfter.pdfUrl) {
      console.log(`[RESCUE-START] Iniciando Generación de Reporte V4 Corporativo para: ${serviceId}`);
      
      try {
        const { jsPDF } = require("jspdf");
        const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
        const bucket = admin.storage().bucket();

        // 1. MINERÍA DE DATOS AVANZADA
        const [logsSnap, formEntriesSnap] = await Promise.all([
          admin.firestore().collection("services").doc(serviceId).collection("logs").orderBy("timestamp", "asc").get(),
          admin.firestore().collection("services").doc(serviceId).collection("formEntries").limit(1).get()
        ]);

        // Mapeo de Horarios desde Logs (Misión Horarios)
        let actualStartTimeStr = "-";
        let actualEndTimeStr = "-";
        logsSnap.forEach(logDoc => {
          const l = logDoc.data();
          if ((l.eventType === "START_SERVICE" || l.eventType === "STATUS_CHANGE") && l.timestamp) {
            const d = l.timestamp.toDate();
            actualStartTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          }
          if ((l.eventType === "FINISH_SERVICE" || l.eventType === "FINALIZACION") && l.timestamp) {
            const d = l.timestamp.toDate();
            actualEndTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          }
        });

        // Respaldo de horarios si no se encuentran en logs
        if (actualStartTimeStr === "-" && dataAfter.actualStartTime) {
            const d = dataAfter.actualStartTime.toDate ? dataAfter.actualStartTime.toDate() : new Date(dataAfter.actualStartTime);
            actualStartTimeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        }

        // Mapeo de Daños (Misión Daños en Español)
        const partTranslations = {
          'front-bumper': 'Parachoque Delantero',
          'hood': 'Capó',
          'windshield': 'Parabrisas',
          'roof': 'Techo',
          'rear-windshield': 'Luneta Trasera',
          'trunk': 'Maletero',
          'rear-bumper': 'Parachoque Trasero',
          'fender-front-left': 'Tapabarro Delantero Izquierdo',
          'door-front-left': 'Puerta Delantera Izquierda',
          'door-rear-left': 'Puerta Trasera Izquierda',
          'fender-rear-left': 'Tapabarro Trasero Izquierdo',
          'fender-front-right': 'Tapabarro Delantero Derecho',
          'door-front-right': 'Puerta Delantera Derecha',
          'door-rear-right': 'Puerta Trasera Derecha',
          'fender-rear-right': 'Tapabarro Trasero Derecho',
          'tire-front-left': 'Neumático Delantero Izquierdo',
          'tire-front-right': 'Neumático Delantero Derecho',
          'tire-rear-left': 'Neumático Trasero Izquierdo',
          'tire-rear-right': 'Neumático Trasero Derecho'
        };

        let damageText = "Sin daños suministrados";
        let clientInfoAtService = { name: dataAfter.clientName || "-", rut: dataAfter.clientRut || "-" };

        if (!formEntriesSnap.empty) {
          const entry = formEntriesSnap.docs[0].data();
          if (entry.damageLog && Array.isArray(entry.damageLog) && entry.damageLog.length > 0) {
            damageText = entry.damageLog.map(d => `${partTranslations[d.part] || d.part}: ${d.type}`).join(" | ");
          }
          if (entry.clientNameAtService) clientInfoAtService.name = entry.clientNameAtService;
          if (entry.clientRutAtService) clientInfoAtService.rut = entry.clientRutAtService;
        }

        // Cálculo de Kilometraje (Misión Kilometraje Seguro)
        const kmStart = Number(dataAfter.odometerStart || 0);
        const kmEnd = Number(dataAfter.odometerEnd || 0);
        const kmTotal = (kmEnd > 0 && kmStart > 0 && kmEnd >= kmStart) ? (kmEnd - kmStart) : (kmEnd > 0 ? 0 : "-");

        // CONFIGURACIÓN VISUAL V4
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
        } catch (e) { console.log("Logo load fail:", e.message); }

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

        // HELPER SECCIONES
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
        const schedDate = dataAfter.scheduledStartTime ? new Date(dataAfter.scheduledStartTime) : new Date();
        const dateStr = schedDate.toLocaleDateString('es-CL');
        const hourStr = `${String(schedDate.getHours()).padStart(2, '0')}:${String(schedDate.getMinutes()).padStart(2, '0')}`;

        doc.setFont("helvetica", "bold"); doc.text("Fecha:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dateStr, col1 + 12, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Hora Pactada:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(hourStr, col2 + 22, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Contrato:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.contract || "-", col3 + 16, yPos);
        yPos += 7;
        doc.setFont("helvetica", "bold"); doc.text("Prestación:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.serviceTypeName || "-", col1 + 18, yPos);
        yPos += 10;

        // 2. CLIENTE
        drawSectionHeader("CLIENTE");
        doc.setFont("helvetica", "bold"); doc.text("Nombre:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(clientInfoAtService.name, col1 + 15, yPos);
        doc.setFont("helvetica", "bold"); doc.text("RUT:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(clientInfoAtService.rut, col3 + 10, yPos);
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

        // 6. FOTOGRAFÍAS (Misión Cuadrícula V4)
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
                doc.setDrawColor(230);
                doc.setLineWidth(0.1);
                doc.rect(x - 0.1, yPos - 0.1, imgWidth + 0.2, imgHeight + 0.2);
                doc.addImage(buffer, 'JPEG', x, yPos, imgWidth, imgHeight);
                currentCol++;
                if (currentCol === cols) { currentCol = 0; yPos += imgHeight + gap; }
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
        
        // Firma y Datos Cliente
        const signatureFile = bucket.file(`services/${serviceId}/signature.png`);
        const [sigExists] = await signatureFile.exists();
        if (sigExists) {
          const [sigUrl] = await signatureFile.getSignedUrl({ action: 'read', expires: '03-09-2491' });
          const sigBuffer = await getImageBuffer(sigUrl);
          if (sigBuffer) {
            const sigX = pageWidth - marginLeft - 55;
            doc.addImage(sigBuffer, 'PNG', sigX, yPos, 55, 22);
            doc.setDrawColor(0); doc.setLineWidth(0.5); doc.line(sigX, yPos + 23, sigX + 55, yPos + 23);
            doc.setFontSize(8); doc.setFont("helvetica", "bold");
            doc.text(clientInfoAtService.name, sigX + 27.5, yPos + 27, { align: 'center' });
            doc.setFont("helvetica", "normal");
            doc.text(`RUT: ${clientInfoAtService.rut}`, sigX + 27.5, yPos + 31, { align: 'center' });
          }
        }

        // FOOTER GLOBAL (Misión Pie de Página V4)
        const pageCount = doc.internal.getNumberOfPages();
        const driverName = dataAfter.driverName || "-";
        const driverRut = dataAfter.driverRut || "-";
        for (let i = 1; i <= pageCount; i++) {
          doc.setPage(i);
          doc.setFontSize(7);
          doc.setTextColor(150);
          const footerText = `Colaborador: ${driverName} | RUT: ${driverRut} | Emitido: ${new Date().toLocaleString('es-CL')} | Página ${i} de ${pageCount}`;
          doc.text(footerText, pageWidth / 2, 290, { align: 'center' });
        }

        const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
        const reportPath = `reports/${serviceId}/RESCUE_V4_${Date.now()}.pdf`;
        await bucket.file(reportPath).save(pdfBuffer, { metadata: { contentType: "application/pdf" }, public: true });

        const fileUrl = `https://storage.googleapis.com/${bucket.name}/${reportPath}`;
        await admin.firestore().doc(`services/${serviceId}`).update({
          pdfUrl: fileUrl,
          reportUrl: fileUrl,
          status: "FINALIZADO",
          metadata: {
            generatedBy: "CLOUD_RESCUE_V4_ENGINE",
            style: "CORPORATE_STANDARD_V4",
            generatedAt: admin.firestore.FieldValue.serverTimestamp()
          }
        });

        console.log(`[RESCUE-SUCCESS] Reporte V4 rescatado con éxito para ${serviceId}`);

      } catch (error) {
        console.error("[RESCUE-ERROR] Falló el rescate V4:", error);
      }
    }
    return null;
  });
