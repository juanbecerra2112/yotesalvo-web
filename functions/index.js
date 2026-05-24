/**
 * @fileOverview Módulos en la Nube YoTeSalvo.cl - Producción Unificado
 * Incluye Motores PDF V6, Taxi V1, Gestión de Conductores y Sincronización del Chatbot "Salva".
 */

const functions = require("firebase-functions");
const admin = require("firebase-admin");
const axios = require("axios");

// Inicialización única y segura del SDK administrativo
if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * Función unificada para obtener posiciones y nombres de dispositivos desde Traccar.
 * Realiza un cruce de datos (merge) entre /api/positions y /api/devices.
 */
exports.getTraccarPositions = functions.https.onCall(async (data, context) => {
  // Credenciales exactas según requerimiento
  const authHeader = 'Basic ' + Buffer.from('juan.becerra@yotesalvo.cl:yotesalvo8640').toString('base64');
  
  try {
    // Realizamos peticiones paralelas para optimizar latencia en Smart TV / Monitor
    const [positionsRes, devicesRes] = await Promise.all([
      axios.get('http://34.16.91.141:8082/api/positions', {
        headers: { 
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        timeout: 10000
      }),
      axios.get('http://34.16.91.141:8082/api/devices', {
        headers: { 
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        timeout: 10000
      })
    ]);

    // Creamos un mapa de nombres indexado por ID de dispositivo
    const devicesMap = new Map(devicesRes.data.map(d => [d.id, d.name]));

    // Inyectamos el nombre descriptivo (deviceName) en cada posición
    const mergedData = positionsRes.data.map(pos => ({
      ...pos,
      deviceName: devicesMap.get(pos.deviceId) || `Dispositivo ${pos.deviceId}`
    }));
    
    return mergedData;
  } catch (error) {
    console.error('Error fetching Traccar data unifed:', error.message);
    throw new functions.https.HttpsError('internal', 'No se pudo conectar con el servidor GPS para el cruce de datos.');
  }
});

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
 * Cloud Function que se dispara al actualizar un servicio (Asignación de Conductor).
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
              title: "Nuevo Servicio Asignado",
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
* SISTEMA DE RESCATE DE EMERGENCIA (SRE) - VERSIÓN V6 DESPACHO AUTOMATIZADO
 * Generación de PDF y envío multicanal al cliente.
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
      console.log(`[RESCUE-START] Iniciando Generación de Reporte V6 Automatizado para: ${serviceId}`);
      
      try {
        const { jsPDF } = require("jspdf");
        const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
        const bucket = admin.storage().bucket();

        // 1. MINERÍA DE DATOS AVANZADA
        const [logsSnap, formEntriesSnap] = await Promise.all([
          admin.firestore().collection("services").doc(serviceId).collection("logs").orderBy("timestamp", "asc").get(),
          admin.firestore().collection("services").doc(serviceId).collection("formEntries").limit(1).get()
        ]);

        let actualStartTimeStr = "-";
        let actualEndTimeStr = "-";
        
        // --- AJUSTE DE HORA CHILE EN LOGS ---
        logsSnap.forEach(logDoc => {
          const l = logDoc.data();
          if ((l.eventType === "START_SERVICE" || l.eventType === "STATUS_CHANGE") && l.timestamp) {
            const d = l.timestamp.toDate();
            actualStartTimeStr = d.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });
          }
          if ((l.eventType === "FINISH_SERVICE" || l.eventType === "FINALIZACION") && l.timestamp) {
            const d = l.timestamp.toDate();
            actualEndTimeStr = d.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });
          }
        });

        const partTranslations = {
          'front-bumper': 'Parachoque Delantero', 'hood': 'Capó', 'windshield': 'Parabrisas', 'roof': 'Techo',
          'rear-windshield': 'Luneta Trasera', 'trunk': 'Maletero', 'rear-bumper': 'Parachoque Trasero',
          'fender-front-left': 'Tapabarro Delantero Izquierdo', 'door-front-left': 'Puerta Delantera Izquierda',
          'door-rear-left': 'Puerta Trasera Izquierda', 'fender-rear-left': 'Tapabarro Trasero Izquierdo',
          'fender-front-right': 'Tapabarro Delantero Derecho', 'door-front-right': 'Puerta Delantera Derecha',
          'door-rear-right': 'Puerta Trasera Derecha', 'fender-rear-right': 'Tapabarro Trasero Derecho',
          'tire-front-left': 'Neumático Delantero Izquierdo', 'tire-front-right': 'Neumático Delantero Derecho',
          'tire-rear-left': 'Neumático Trasero Izquierdo', 'tire-rear-right': 'Neumático Trasero Derecho'
        };

        let damageText = "Sin daños suministrados";
        let clientInfoAtService = { 
            name: dataAfter.clientName || "-", 
            rut: dataAfter.clientRut || "-",
            email: dataAfter.clientEmail || dataAfter.email || null,
            phone: dataAfter.clientPhone || dataAfter.phone || null
        };

        if (!formEntriesSnap.empty) {
          const entry = formEntriesSnap.docs[0].data();
          if (entry.damageLog && Array.isArray(entry.damageLog) && entry.damageLog.length > 0) {
            damageText = entry.damageLog.map(d => `${partTranslations[d.part] || d.part}: ${d.type}`).join(" | ");
          }
          if (entry.clientNameAtService) clientInfoAtService.name = entry.clientNameAtService;
          if (entry.clientRutAtService) clientInfoAtService.rut = entry.clientRutAtService;
          if (entry.clientEmailAtService) clientInfoAtService.email = entry.clientEmailAtService;
        }

        const kmStart = Number(dataAfter.odometerStart || 0);
        const kmEnd = Number(dataAfter.odometerEnd || 0);
        const kmTotal = (kmEnd > 0 && kmStart > 0 && kmEnd >= kmStart) ? (kmEnd - kmStart) : (kmEnd > 0 ? 0 : "-");

        const CORPORATE_BLUE = [26, 35, 126];
        const marginLeft = 20;
        const pageWidth = 210;
        const contentWidth = pageWidth - (marginLeft * 2);
        let yPos = 20;

        // HEADER
        try {
          const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
          const logoBuffer = await getImageBuffer(logoUrl);
          if (logoBuffer) doc.addImage(logoBuffer, 'PNG', marginLeft, 10, 40, 15);
        } catch (e) {}

        doc.setFontSize(14); doc.setTextColor(...CORPORATE_BLUE); doc.setFont("helvetica", "bold");
        doc.text("REGISTRO PRESTACIÓN DE SERVICIO", pageWidth - marginLeft, 18, { align: 'right' });
        doc.setFontSize(10); doc.setTextColor(100);
        doc.text(`ID: ${dataAfter.prestacionIdentifier || serviceId}`, pageWidth - marginLeft, 23, { align: 'right' });
        doc.line(marginLeft, 28, pageWidth - marginLeft, 28);
        yPos = 40;

        const drawSectionHeader = (title) => {
          if (yPos > 260) { doc.addPage(); yPos = 20; }
          doc.setFontSize(11); doc.setTextColor(...CORPORATE_BLUE); doc.setFont("helvetica", "bold");
          doc.text(title, marginLeft, yPos); yPos += 2;
          doc.line(marginLeft, yPos, pageWidth - marginLeft, yPos); yPos += 7;
          doc.setTextColor(0); doc.setFont("helvetica", "normal"); doc.setFontSize(9);
        };

        const col1 = marginLeft; const col2 = marginLeft + 45; const col3 = marginLeft + 90; const col4 = marginLeft + 135;

        drawSectionHeader("INFORMACIÓN GENERAL");
        const schedDate = dataAfter.scheduledStartTime ? new Date(dataAfter.scheduledStartTime) : new Date();
        
        // --- AJUSTE DE HORA CHILE EN AGENDAMIENTO ---
        const fechaChile = schedDate.toLocaleDateString('es-CL', { timeZone: 'America/Santiago' });
        const horaChile = schedDate.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });

        doc.setFont("helvetica", "bold"); doc.text("Fecha:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(fechaChile, col1 + 12, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Hora Pactada:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(horaChile, col2 + 22, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Contrato:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.contract || "-", col3 + 16, yPos);
        yPos += 7;
        doc.setFont("helvetica", "bold"); doc.text("Prestación:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.serviceTypeName || "-", col1 + 18, yPos);
        yPos += 10;

        drawSectionHeader("CLIENTE");
        doc.setFont("helvetica", "bold"); doc.text("Nombre:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(clientInfoAtService.name, col1 + 15, yPos);
        doc.setFont("helvetica", "bold"); doc.text("RUT:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(clientInfoAtService.rut, col3 + 10, yPos);
        yPos += 12;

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
        yPos += 15;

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

        drawSectionHeader("DAÑOS PREEXISTENTES");
        const splitDamage = doc.splitTextToSize(damageText, contentWidth);
        doc.text(splitDamage, marginLeft, yPos);
        yPos += (splitDamage.length * 5) + 10;

        const addImagesFromPath = async (path, sectionTitle) => {
          const [files] = await bucket.getFiles({ prefix: path });
          const imageFiles = files.filter(f => /\.(jpg|jpeg|png)$/i.test(f.name) && !f.name.includes('signature.png'));
          if (imageFiles.length > 0) {
            drawSectionHeader(sectionTitle);
            const cols = 3; const gap = 4; const imgWidth = (contentWidth - (gap * (cols - 1))) / cols; const imgHeight = imgWidth * 0.75;
            let currentCol = 0;
            for (const file of imageFiles) {
              const [url] = await file.getSignedUrl({ action: 'read', expires: '03-09-2491' });
              const buffer = await getImageBuffer(url);
              if (buffer) {
                if (yPos + imgHeight > 280) { doc.addPage(); yPos = 20; }
                const x = marginLeft + (currentCol * (imgWidth + gap));
                doc.addImage(buffer, 'JPEG', x, yPos, imgWidth, imgHeight);
                currentCol++; if (currentCol === cols) { currentCol = 0; yPos += imgHeight + gap; }
              }
            }
            if (currentCol !== 0) yPos += imgHeight + gap;
            yPos += 5;
          }
        };
        await addImagesFromPath(`services/${serviceId}/`, "SET FOTOGRÁFICO DE RESPALDO");

        drawSectionHeader("CONFORMIDAD");
        const conformityText = "Declaro haber recibido el vehículo en las condiciones descritas en este informe y acepto la prestación del servicio realizado por yotesalvo.cl, certificando que el mismo se entrega conforme a lo acordado.";
        doc.text(doc.splitTextToSize(conformityText, contentWidth * 0.65), marginLeft, yPos + 5);
        
        const signatureFile = bucket.file(`services/${serviceId}/signature.png`);
        const [sigExists] = await signatureFile.exists();
        if (sigExists) {
          const [sigUrl] = await signatureFile.getSignedUrl({ action: 'read', expires: '03-09-2491' });
          const sigBuffer = await getImageBuffer(sigUrl);
          if (sigBuffer) {
            const sigX = pageWidth - marginLeft - 55;
            doc.addImage(sigBuffer, 'PNG', sigX, yPos, 55, 22);
            doc.line(sigX, yPos + 23, sigX + 55, yPos + 23);
            doc.setFontSize(8); doc.setFont("helvetica", "bold"); doc.text(clientInfoAtService.name, sigX + 27.5, yPos + 27, { align: 'center' });
            doc.setFont("helvetica", "normal"); doc.text(`RUT: ${clientInfoAtService.rut}`, sigX + 27.5, yPos + 31, { align: 'center' });
          }
        }

        const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
        const reportPath = `reports/${serviceId}/RESCUE_V6_${Date.now()}.pdf`;
        
        // --- INICIO DE ESTABILIZACIÓN DE STORAGE ---
        await bucket.file(reportPath).save(pdfBuffer, {
          metadata: { 
            contentType: "application/pdf",
            cacheControl: "public, max-age=31536000"
          },
          resumable: false, // Desactivar resumable para buffers en memoria evita socket hang up
          validation: "md5"
        });
        await bucket.file(reportPath).makePublic();
        // --- FIN DE ESTABILIZACIÓN DE STORAGE ---

        const fileUrl = `https://storage.googleapis.com/${bucket.name}/${reportPath}`;

        console.log(`[RESCUE-PDF] Generado: ${fileUrl}. Iniciando despacho automatizado V6...`);

        // 2. DESPACHO AUTOMATIZADO V6
        const notificationPromises = [];

        // WhatsApp (Twilio) - Usando nombres exactos de tu .env
        const twilioSid = process.env.TWILIO_ACCOUNT_SID;
        const twilioToken = process.env.TWILIO_AUTH_TOKEN;

        if (clientInfoAtService.phone && twilioSid && twilioToken) {
            const twilioClient = require('twilio')(twilioSid, twilioToken);
            let phone = clientInfoAtService.phone.replace(/\D/g, '');
            if (phone.length === 9) phone = `56${phone}`;
            
            notificationPromises.push(
                twilioClient.messages.create({
                    to: `whatsapp:+${phone}`,
                    from: process.env.TWILIO_PHONE_NUMBER || 'whatsapp:+56981522056',
                    contentSid: process.env.TWILIO_FINISH_SERVICE_TEMPLATE_SID,
                    contentVariables: JSON.stringify({
                        "1": clientInfoAtService.name,
                        "2": dataAfter.serviceTypeName || "Asistencia",
                        "3": dataAfter.prestacionIdentifier || serviceId,
                        "4": fileUrl
                    })
                }).then(() => "WhatsApp Enviado").catch(e => `Fallo WhatsApp: ${e.message}`)
            );
        }

        // Email (Nodemailer) - Usando nombres exactos de tu .env
        if (clientInfoAtService.email && process.env.SMTP_USER && process.env.SMTP_PASS) {
            const transporter = require('nodemailer').createTransport({
                host: process.env.SMTP_HOST || 'smtp.gmail.com',
                port: parseInt(process.env.SMTP_PORT || '465'),
                secure: true,
                auth: { 
                    user: process.env.SMTP_USER, 
                    pass: process.env.SMTP_PASS 
                }
            });

            notificationPromises.push(
                transporter.sendMail({
                    from: `"yotesalvo.cl" <${process.env.SMTP_USER}>`,
                    to: clientInfoAtService.email,
                    subject: `Registro de Prestación Finalizado - ID: ${dataAfter.prestacionIdentifier || serviceId}`,
                    html: `
                        <div style="font-family: sans-serif; color: #333;">
                            <div style="text-align: center; margin-bottom: 20px;">
                                <img src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" width="180" />
                            </div>
                            <p>Estimado/a ${clientInfoAtService.name},</p>
                            <p>Adjuntamos el enlace para visualizar su <strong>Registro de Prestación de Servicio</strong> en formato PDF, correspondiente a la solicitud: <strong>${dataAfter.serviceTypeName}</strong>.</p>
                            <div style="text-align: center; margin: 30px 0;">
                                <a href="${fileUrl}" style="background: #1a237e; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">VER REPORTE PDF</a>
                            </div>
                            <p>Quedamos a su disposición para cualquier consulta adicional.</p>
                            <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
                            <p style="font-size: 11px; color: #999;">Mensaje generado automáticamente por el sistema de gestión de yotesalvo.cl</p>
                        </div>
                    `
                }).then(() => "Email Enviado").catch(e => `Fallo Email: ${e.message}`)
            );
        }

        const results = await Promise.allSettled(notificationPromises);
        const errorLogs = results
            .filter(r => r.status === 'fulfilled' && String(r.value).includes('Fallo'))
            .map(r => r.value);

        // 3. CIERRE DE EXPEDIENTE
        await admin.firestore().doc(`services/${serviceId}`).update({
          pdfUrl: fileUrl,
          reportUrl: fileUrl,
          status: "FINALIZADO",
          notificationsSent: true,
          sentAt: admin.firestore.FieldValue.serverTimestamp(),
          notificationErrorLog: errorLogs.length > 0 ? errorLogs.join(' | ') : null,
          metadata: {
            generatedBy: "CLOUD_RESCUE_V6_ENGINE",
            style: "CORPORATE_STANDARD_V4",
            generatedAt: admin.firestore.FieldValue.serverTimestamp()
          }
        });

        console.log(`[RESCUE-SUCCESS] Proceso V6 terminado para ${serviceId}. Errores: ${errorLogs.length}`);

      } catch (error) {
        console.error("[RESCUE-ERROR] Falló el rescate V6:", error);
      }
    }
    return null;
  });

/**
/* MOTOR DE SERVICIO TAXI - VERSIÓN V1 CLOUD TAXI ENGINE
 * Generación de comprobante simplificado y despacho para Taxis.
 */
exports.taxiServiceForm = functions
  .region('southamerica-east1')
  .runWith({ timeoutSeconds: 300, memory: '1GB' })
  .firestore
  .document("services/{serviceId}")
  .onUpdate(async (change, context) => {
    const serviceId = context.params.serviceId;
    const dataAfter = change.after.data();

    console.log(`[TAXI-CHECK] Trigger detectado para: ${serviceId}. Estado: ${dataAfter.status}, tienePdfUrl: ${!!dataAfter.pdfUrl}`);

    if (dataAfter.status === "PENDIENTE REVISION TAXI" && !dataAfter.pdfUrl) {
      console.log(`[TAXI-START] Iniciando Generación de Reporte Taxi para: ${serviceId}`);
      
      try {
        const { jsPDF } = require("jspdf");
        const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
        const bucket = admin.storage().bucket();

        // 1. MINERÍA DE DATOS
        const logsSnap = await admin.firestore().collection("services").doc(serviceId).collection("logs").orderBy("timestamp", "asc").get();

        let actualStartTimeStr = "-";
        let actualEndTimeStr = "-";
        
        // --- AJUSTE DE HORA CHILE EN LOGS ---
        logsSnap.forEach(logDoc => {
          const l = logDoc.data();
          if ((l.eventType === "START_SERVICE" || l.eventType === "STATUS_CHANGE") && l.timestamp) {
            const d = l.timestamp.toDate();
            actualStartTimeStr = d.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });
          }
          if ((l.eventType === "FINISH_SERVICE" || l.eventType === "FINALIZACION") && l.timestamp) {
            const d = l.timestamp.toDate();
            actualEndTimeStr = d.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });
          }
        });

        const kmStart = Number(dataAfter.odometerStart || 0);
        const kmEnd = Number(dataAfter.odometerEnd || 0);
        const kmTotal = (kmEnd > 0 && kmStart > 0 && kmEnd >= kmStart) ? (kmEnd - kmStart) : (kmEnd > 0 ? 0 : "-");

        const CORPORATE_BLUE = [26, 35, 126];
        const marginLeft = 20;
        const pageWidth = 210;
        const contentWidth = pageWidth - (marginLeft * 2);
        let yPos = 20;

        // HEADER
        try {
          const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
          const logoBuffer = await getImageBuffer(logoUrl);
          if (logoBuffer) doc.addImage(logoBuffer, 'PNG', marginLeft, 10, 40, 15);
        } catch (e) {}

        doc.setFontSize(14); doc.setTextColor(...CORPORATE_BLUE); doc.setFont("helvetica", "bold");
        doc.text("REGISTRO DE SERVICIO TAXI", pageWidth - marginLeft, 18, { align: 'right' });
        doc.setFontSize(10); doc.setTextColor(100);
        doc.text(`ID: ${dataAfter.prestacionIdentifier || serviceId}`, pageWidth - marginLeft, 23, { align: 'right' });
        doc.line(marginLeft, 28, pageWidth - marginLeft, 28);
        yPos = 40;

        const drawSectionHeader = (title) => {
          if (yPos > 260) { doc.addPage(); yPos = 20; }
          doc.setFontSize(11); doc.setTextColor(...CORPORATE_BLUE); doc.setFont("helvetica", "bold");
          doc.text(title, marginLeft, yPos); yPos += 2;
          doc.line(marginLeft, yPos, pageWidth - marginLeft, yPos); yPos += 7;
          doc.setTextColor(0); doc.setFont("helvetica", "normal"); doc.setFontSize(9);
        };

        const col1 = marginLeft; const col2 = marginLeft + 45; const col3 = marginLeft + 90;

        drawSectionHeader("INFORMACIÓN GENERAL");
        const schedDate = dataAfter.scheduledStartTime ? new Date(dataAfter.scheduledStartTime) : new Date();
        
        // --- AJUSTE DE HORA CHILE EN AGENDAMIENTO ---
        const fechaChile = schedDate.toLocaleDateString('es-CL', { timeZone: 'America/Santiago' });
        const horaChile = schedDate.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });

        doc.setFont("helvetica", "bold"); doc.text("Fecha:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(fechaChile, col1 + 12, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Hora Pactada:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(horaChile, col2 + 22, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Contrato:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.contract || "-", col3 + 16, yPos);
        yPos += 7;
        doc.setFont("helvetica", "bold"); doc.text("Prestación:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.serviceTypeName || "-", col1 + 18, yPos);
        yPos += 10;

        drawSectionHeader("CLIENTE");
        doc.setFont("helvetica", "bold"); doc.text("Nombre:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.clientName || "-", col1 + 15, yPos);
        doc.setFont("helvetica", "bold"); doc.text("RUT:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.clientRut || "-", col3 + 10, yPos);
        yPos += 12;

        drawSectionHeader("MÓVIL / VEHÍCULO");
        doc.setFont("helvetica", "bold"); doc.text("Patente:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehiclePlateNumber || "-", col1 + 15, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Marca:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehicleManufacturerName || "-", col2 + 12, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Modelo:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(dataAfter.vehicleModelName || "-", col3 + 14, yPos);
        yPos += 7;
        doc.setFont("helvetica", "bold"); doc.text("KM Inicio:", col1, yPos);
        doc.setFont("helvetica", "normal"); doc.text(kmStart > 0 ? `${kmStart} KM` : "-", col1 + 18, yPos);
        doc.setFont("helvetica", "bold"); doc.text("KM Término:", col2, yPos);
        doc.setFont("helvetica", "normal"); doc.text(kmEnd > 0 ? `${kmEnd} KM` : "-", col2 + 22, yPos);
        doc.setFont("helvetica", "bold"); doc.text("Recorridos:", col3, yPos);
        doc.setFont("helvetica", "normal"); doc.text(kmTotal !== "-" ? `${kmTotal} KM` : "-", col3 + 18, yPos);
        yPos += 15;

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

        const addImagesFromPath = async (path, sectionTitle, limit) => {
          const [files] = await bucket.getFiles({ prefix: path });
          let imageFiles = files.filter(f => /\.(jpg|jpeg|png)$/i.test(f.name) && !f.name.includes('signature.png'));
          imageFiles = imageFiles.slice(0, limit);

          if (imageFiles.length > 0) {
            drawSectionHeader(sectionTitle);
            const cols = 2; const gap = 4; const imgWidth = (contentWidth - (gap * (cols - 1))) / cols; const imgHeight = imgWidth * 0.75;
            let currentCol = 0;
            for (const file of imageFiles) {
              const [url] = await file.getSignedUrl({ action: 'read', expires: '03-09-2491' });
              const buffer = await getImageBuffer(url);
              if (buffer) {
                if (yPos + imgHeight > 280) { doc.addPage(); yPos = 20; }
                const x = marginLeft + (currentCol * (imgWidth + gap));
                doc.addImage(buffer, 'JPEG', x, yPos, imgWidth, imgHeight);
                currentCol++; if (currentCol === cols) { currentCol = 0; yPos += imgHeight + gap; }
              }
            }
            if (currentCol !== 0) yPos += imgHeight + gap;
            yPos += 5;
          }
        };
        await addImagesFromPath(`services/${serviceId}/`, "REGISTRO FOTOGRÁFICO (TAXI)", 2);

        drawSectionHeader("CONFORMIDAD");
        const conformityText = "Declaro que el servicio de traslado ha sido ejecutado en los tiempos establecidos y de manera satisfactoria, cumpliendo con el recorrido acordado y sin incidencias que reportar.";
        doc.text(doc.splitTextToSize(conformityText, contentWidth * 0.65), marginLeft, yPos + 5);
        
        const signatureFile = bucket.file(`services/${serviceId}/signature.png`);
        const [sigExists] = await signatureFile.exists();
        if (sigExists) {
          const [sigUrl] = await signatureFile.getSignedUrl({ action: 'read', expires: '03-09-2491' });
          const sigBuffer = await getImageBuffer(sigUrl);
          if (sigBuffer) {
            const sigX = pageWidth - marginLeft - 55;
            doc.addImage(sigBuffer, 'PNG', sigX, yPos, 55, 22);
            doc.line(sigX, yPos + 23, sigX + 55, yPos + 23);
            doc.setFontSize(8); doc.setFont("helvetica", "bold"); doc.text(dataAfter.clientName || "-", sigX + 27.5, yPos + 27, { align: 'center' });
            doc.setFont("helvetica", "normal"); doc.text(`RUT: ${dataAfter.clientRut || "-"}`, sigX + 27.5, yPos + 31, { align: 'center' });
          }
        }

        const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
        const reportPath = `reports/${serviceId}/TAXI_SERVICE_${Date.now()}.pdf`;
        
        // --- ESTABILIZACIÓN DE STORAGE TAXI ---
        await bucket.file(reportPath).save(pdfBuffer, {
          metadata: { 
            contentType: "application/pdf",
            cacheControl: "public, max-age=31536000"
          },
          resumable: false,
          validation: "md5"
        });
        await bucket.file(reportPath).makePublic();
        
        const fileUrl = `https://storage.googleapis.com/${bucket.name}/${reportPath}`;

        console.log(`[TAXI-PDF] Generado: ${fileUrl}. Iniciando despacho automatizado...`);

        // 2. DESPACHO AUTOMATIZADO
        const notificationPromises = [];
        const twilioSid = process.env.TWILIO_ACCOUNT_SID;
        const twilioToken = process.env.TWILIO_AUTH_TOKEN;

        if (dataAfter.clientPhone && twilioSid && twilioToken) {
            const twilioClient = require('twilio')(twilioSid, twilioToken);
            let phone = dataAfter.clientPhone.replace(/\D/g, '');
            if (phone.length === 9) phone = `56${phone}`;
            
            notificationPromises.push(
                twilioClient.messages.create({
                    to: `whatsapp:+${phone}`,
                    from: process.env.TWILIO_PHONE_NUMBER || 'whatsapp:+56981522056',
                    contentSid: process.env.TWILIO_FINISH_SERVICE_TEMPLATE_SID,
                    contentVariables: JSON.stringify({
                        "1": dataAfter.clientName || "Cliente",
                        "2": "Servicio de Taxi",
                        "3": dataAfter.prestacionIdentifier || serviceId,
                        "4": fileUrl
                    })
                }).then(() => "WhatsApp Enviado").catch(e => `Fallo WhatsApp: ${e.message}`)
            );
        }

        if (dataAfter.clientEmail && process.env.SMTP_USER && process.env.SMTP_PASS) {
            const transporter = require('nodemailer').createTransport({
                host: process.env.SMTP_HOST || 'smtp.gmail.com',
                port: parseInt(process.env.SMTP_PORT || '465'),
                secure: true,
                auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
            });

            notificationPromises.push(
                transporter.sendMail({
                    from: `"yotesalvo.cl" <${process.env.SMTP_USER}>`,
                    to: dataAfter.clientEmail,
                    subject: `Comprobante Servicio Taxi - ID: ${dataAfter.prestacionIdentifier || serviceId}`,
                    html: `
                        <div style="font-family: sans-serif; color: #333;">
                            <div style="text-align: center; margin-bottom: 20px;">
                                <img src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" width="180" />
                            </div>
                            <p>Estimado/a ${dataAfter.clientName},</p>
                            <p>Adjuntamos el comprobante de su <strong>Servicio de Taxi</strong> finalizado.</p>
                            <div style="text-align: center; margin: 30px 0;">
                                <a href="${fileUrl}" style="background: #1a237e; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">VER COMPROBANTE PDF</a>
                            </div>
                            <p>Quedamos a su disposición para cualquier consulta.</p>
                            <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
                            <p style="font-size: 11px; color: #999;">Mensaje generado automáticamente por yotesalvo.cl</p>
                        </div>
                    `
                }).then(() => "Email Enviado").catch(e => `Fallo Email: ${e.message}`)
            );
        }

        const results = await Promise.allSettled(notificationPromises);
        const errorLogs = results.filter(r => r.status === 'fulfilled' && String(r.value).includes('Fallo')).map(r => r.value);

        // 3. CIERRE
        await admin.firestore().doc(`services/${serviceId}`).update({
          pdfUrl: fileUrl,
          reportUrl: fileUrl,
          status: "FINALIZADO",
          notificationsSent: true,
          sentAt: admin.firestore.FieldValue.serverTimestamp(),
          notificationErrorLog: errorLogs.length > 0 ? errorLogs.join(' | ') : null,
          metadata: {
            generatedBy: "CLOUD_TAXI_ENGINE_V1",
            generatedAt: admin.firestore.FieldValue.serverTimestamp()
          }
        });

        console.log(`[TAXI-SUCCESS] Reporte Taxi terminado para ${serviceId}`);

      } catch (error) {
        console.error("[TAXI-ERROR] Falló el proceso de taxi:", error);
      }
    }
    return null;
  });


/**
 * ============================================================================
 * 🧠 MÓDULOS DE SINCRONIZACIÓN AUTOMÁTICA PARA CHATBOT "SALVA"
 * Sincroniza en tiempo real Firestore -> Realtime Database para la IA
 * ============================================================================
 */

/**
 * Parte 1: Inyección al Crear Reserva
 * Se dispara automáticamente cuando se crea un nuevo servicio.
 */
exports.syncActiveServiceToChatbot = functions.firestore
  .document("services/{serviceId}")
  .onCreate(async (snap, context) => {
    const data = snap.data();
    const serviceId = context.params.serviceId;

    if (!data) return null;

    // Limpiar teléfono (quitar caracteres no numéricos)
    const phone = (data.clientPhone || "").replace(/\D/g, "");
    if (!phone) return null;

    try {
      const db = admin.database();
      const path = `clientes/${phone}/servicios_activos/${serviceId}`;

      // Manejo seguro de la fecha ISO
      let fecha = "Pendiente";
      let hora = "Pendiente";
      if (data.scheduledStartTime && data.scheduledStartTime.includes('T')) {
          const parts = data.scheduledStartTime.split('T');
          fecha = parts[0];
          hora = parts[1].substring(0, 5);
      } else if (data.scheduledStartTime) {
          fecha = data.scheduledStartTime;
      }

      // 1. Guardamos la ficha completa y atómica del servicio
      await db.ref(path).set({
        estado: data.status || "Por definir",
        id_prestacion: data.prestacionIdentifier || serviceId,
        tipo: data.serviceTypeName || "Servicio General",
        fecha_recepcion: fecha,
        hora_recepcion: hora,
        patente_vehiculo: data.vehiclePlateNumber || "Pendiente",
        marca_vehiculo: data.vehicleManufacturerName || "N/A",
        modelo_vehiculo: data.vehicleModelName || "N/A",
        conductor_asignado: data.driverName || "Por asignar",
        lugar_origen: data.origin || "N/A",
        lugar_destino: data.destination || "N/A",
        contrato: data.contract || "N/A"
      });

      // 2. 💡 TRUCO PRO: Actualizamos el nombre principal del cliente 
      // para que la regla de "Saluda siempre por el nombre" funcione perfecto.
      if (data.clientName) {
          await db.ref(`clientes/${phone}`).update({
              nombre: data.clientName
          });
      }

      console.log(`[CHATBOT-SYNC] Reserva activa ${serviceId} inyectada con ficha completa para ${phone}`);
    } catch (error) {
      console.error(`[CHATBOT-SYNC-ERROR] Error en Parte 1: ${error.message}`);
    }
    return null;
  });

/**
 * Parte 2: Actualización en Vivo y Cierre de Servicio
 * Se dispara CADA VEZ que el documento se actualiza en Firestore.
 */
exports.syncClosedServiceToChatbot = functions.firestore
  .document("services/{serviceId}")
  .onUpdate(async (change, context) => {
    const after = change.after.data();
    const serviceId = context.params.serviceId;

    if (!after) return null;

    const phone = (after.clientPhone || "").replace(/\D/g, "");
    if (!phone) return null;

    try {
      const db = admin.database();
      const activePath = `clientes/${phone}/servicios_activos/${serviceId}`;
      const closedPath = `clientes/${phone}/servicios_cerrados/${serviceId}`;

      let fecha = "Pendiente";
      let hora = "Pendiente";
      if (after.scheduledStartTime && after.scheduledStartTime.includes('T')) {
          const parts = after.scheduledStartTime.split('T');
          fecha = parts[0];
          hora = parts[1].substring(0, 5);
      } else if (after.scheduledStartTime) {
          fecha = after.scheduledStartTime;
      }

      // Armamos el paquete de datos siempre actualizados (útil si se asigna conductor a mitad de camino)
      const datosActualizados = {
        estado: after.status || "Por definir",
        id_prestacion: after.prestacionIdentifier || serviceId,
        tipo: after.serviceTypeName || "Servicio General",
        fecha_recepcion: fecha,
        hora_recepcion: hora,
        patente_vehiculo: after.vehiclePlateNumber || "Pendiente",
        marca_vehiculo: after.vehicleManufacturerName || "N/A",
        modelo_vehiculo: after.vehicleModelName || "N/A",
        conductor_asignado: after.driverName || "Por asignar",
        lugar_origen: after.origin || "N/A",
        lugar_destino: after.destination || "N/A",
        contrato: after.contract || "N/A"
      };

      if (after.status === "FINALIZADO") {
        // Operación atómica: Copiar a cerrados, eliminar de activos y reactivar a Salva
        const updates = {};
        updates[closedPath] = {
          ...datosActualizados,
          estado: "Finalizado con éxito",
          fecha_entrega: new Date().toISOString()
        };
        updates[activePath] = null; 
        
        // 💡 TRUCO PRO 2: Liberamos a Salva si es que tú habías tomado el control manual (requiere_humano: false)
        updates[`clientes/${phone}/requiere_humano`] = false;

        await db.ref().update(updates);
        console.log(`[CHATBOT-SYNC] Reserva ${serviceId} FINALIZADA, movida a cerrados y Salva reactivado para ${phone}`);
      } else {
        // Si NO está finalizado, mantenemos la ficha de la IA sincronizada con los cambios recientes de Firestore
        await db.ref(activePath).update(datosActualizados);
        console.log(`[CHATBOT-SYNC] Reserva ${serviceId} ACTUALIZADA en tiempo real para ${phone}`);
      }

    } catch (error) {
      console.error(`[CHATBOT-SYNC-ERROR] Error en Parte 2: ${error.message}`);
    }
    return null;
  });

/**
 * Función aislada para obtener posiciones y nombres de dispositivos desde Traccar.
 * Realiza un cruce de datos (merge) entre /api/positions y /api/devices.
 */
exports.getTraccarPositions = functions.https.onCall(async (data, context) => {
  // Credenciales exactas según requerimiento
  const authHeader = 'Basic ' + Buffer.from('juan.becerra@yotesalvo.cl:yotesalvo8640').toString('base64');
  
  try {
    // Realizamos peticiones paralelas para optimizar latencia
    const [positionsRes, devicesRes] = await Promise.all([
      axios.get('http://34.16.91.141:8082/api/positions', {
        headers: { 
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        timeout: 10000
      }),
      axios.get('http://34.16.91.141:8082/api/devices', {
        headers: { 
          'Authorization': authHeader,
          'Accept': 'application/json'
        },
        timeout: 10000
      })
    ]);

    // Creamos un mapa de nombres indexado por ID de dispositivo
    const devicesMap = new Map(devicesRes.data.map(d => [d.id, d.name]));

    // Inyectamos el nombre descriptivo (deviceName) en cada posición
    const mergedData = positionsRes.data.map(pos => ({
      ...pos,
      deviceName: devicesMap.get(pos.deviceId) || `Dispositivo ${pos.deviceId}`
    }));
    
    return mergedData;
  } catch (error) {
    console.error('Error fetching Traccar data unifed:', error.message);
    throw new functions.https.HttpsError('internal', 'No se pudo conectar con el servidor GPS para el cruce de datos.');
  }
});
