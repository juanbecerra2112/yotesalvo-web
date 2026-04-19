// This file simulates a response from a Gmail API service.
// In a real application, this would be fetched from a secure backend endpoint.

export const mockEmails = [
    {
        id: '1',
        from: 'cliente.importante@example.com',
        subject: 'URGENTE: Requerimiento de Conductor de Reemplazo - Patente GHJK78',
        date: '2024-05-20T10:00:00Z',
        body: `
            <div style="font-family: Arial, sans-serif; font-size: 14px;">
                <p>Buenos días equipo de yotesalvo,</p>
                <p>Necesitamos con urgencia un <strong>Conductor de Reemplazo</strong> para hoy.</p>
                <br>
                <p><strong>Detalles del servicio:</strong></p>
                <ul>
                    <li><strong>Cliente:</strong> Automotora Central</li>
                    <li><strong>Patente:</strong> GHJK78</li>
                    <li><strong>Fecha:</strong> Mañana, 21 de mayo</li>
                    <li><strong>Hora:</strong> 09:00 AM</li>
                    <li><strong>Origen:</strong> Av. Vitacura 2800, Las Condes</li>
                    <li><strong>Destino:</strong> Planta de Revisión Técnica San Joaquín, Av. Carlos Valdovinos 590</li>
                </ul>
                <br>
                <p>Por favor, confirmar la asignación a la brevedad.</p>
                <p>Saludos cordiales,</p>
                <p><strong>Juan Pérez</strong><br>Jefe de Operaciones<br>Automotora Central</p>
            </div>
        `
    },
    {
        id: '2',
        from: 'asistencia@seguros-vida.cl',
        subject: 'Solicitud de servicio para asegurado - Patente LMNOP1',
        date: '2024-05-20T09:30:00Z',
        body: `
            <div style="font-family: Calibri, sans-serif; font-size: 11pt;">
                <p>Estimados,</p>
                <p>Se solicita coordinar un servicio de <strong>Conductor de Reemplazo</strong> para nuestro asegurado, Sr. Ricardo González.</p>
                <p><u>Datos del servicio:</u></p>
                <p><strong>ID Cliente Interno:</strong> SV-98765</p>
                <p><strong>Patente:</strong> LMNOP1</p>
                <p><strong>Tipo de Servicio:</strong> Conductor de Reemplazo</p>
                <p><strong>Fecha y Hora:</strong> 22/05/2024 a las 14:30 hrs.</p>
                <p><strong>Dirección de Origen:</strong> Calle El Roble 1050, Maipú.</p>
                <p><strong>Dirección de Destino:</strong> Taller "Mecánica Rápida", Bellavista 0503, Providencia.</p>
                <p><strong>Observaciones:</strong> El cliente indica que el auto tiene un ruido en el motor. Dejar en taller para diagnóstico.</p>
                <p>Quedamos atentos a su confirmación.</p>
                <p>Atte.,</p>
                <p>Mesa de Ayuda - Seguros Vida</p>
            </div>
        `
    },
    {
        id: '3',
        from: 'operaciones@rentacar-premium.com',
        subject: 'Coordinación Múltiple para Flota - Varias Patentes',
        date: '2024-05-19T17:00:00Z',
        body: `
            <div style="font-family: Verdana, sans-serif; font-size: 13px; line-height: 1.6;">
                <h3>Estimado equipo de yotesalvo.cl,</h3>
                <p>Junto con saludar, solicito agendar las siguientes prestaciones para nuestra flota:</p>
                
                <h4>Prestación 1: Traslado a Lavado</h4>
                <ul>
                    <li><strong>Patente:</strong> XYZA99</li>
                    <li><strong>Servicio:</strong> Traslado Simple</li>
                    <li><strong>Fecha:</strong> 23 de Mayo</li>
                    <li><strong>Hora:</strong> 10:00 AM</li>
                    <li><strong>Origen:</strong> Estacionamiento Aeropuerto SCL, Bodega 3</li>
                    <li><strong>Destino:</strong> Centro de Lavado "CleanCar", ENEA, Pudahuel</li>
                </ul>

                <h4>Prestación 2: Lavado de Vehículo</h4>
                <ul>
                    <li><strong>Patente:</strong> XYZA99</li>
                    <li><strong>Servicio:</strong> Lavado Full</li>
                    <li><strong>Fecha:</strong> 23 de Mayo</li>
                    <li><strong>Hora:</strong> 11:00 AM (aprox.)</li>
                    <li><strong>Ubicación:</strong> Centro de Lavado "CleanCar"</li>
                </ul>
                <p>Agradeceré su pronta gestión y confirmación de los conductores.</p>
                <p>Saludos,</p>
                <p><strong>Ana Castro</strong><br>Coordinadora de Flota<br>Rentacar Premium</p>
            </div>
        `
    }
];
