
'use server';

/**
 * A generic helper function to interact with the WooCommerce API.
 * It handles authentication and basic error handling.
 * @param path The API endpoint path (e.g., 'orders').
 * @param options The standard fetch options (method, body, etc.).
 * @returns The JSON response from the API.
 */
async function getWooCommerceApi(path: string, options: RequestInit = {}) {
    const { WC_KEY, WC_SECRET } = process.env;
    const WOO_BASE_URL = 'https://yotesalvo.cl/wp-json/wc/v3/';

    if (!WC_KEY || !WC_SECRET) {
        console.error("WooCommerce API credentials are not configured in environment variables (WC_KEY, WC_SECRET).");
        throw new Error("Credenciales de WooCommerce no configuradas.");
    }
    
    const urlSeparator = path.includes('?') ? '&' : '?';
    const urlWithAuth = `${WOO_BASE_URL}${path}${urlSeparator}consumer_key=${WC_KEY}&consumer_secret=${WC_SECRET}`;

    const headers = {
        'Content-Type': 'application/json',
    };

    try {
        // --- DEPURACIÓN: Log de la URL (sin el secret) ---
        console.log("[WooCommerce Service] Intentando conectar a:", urlWithAuth.replace(WC_SECRET, '***SECRET***'));

        const response = await fetch(urlWithAuth, {
            ...options,
            headers,
            // --- DEPURACIÓN: Deshabilitar caché de Next.js ---
            cache: 'no-store'
        });

        // --- DEPURACIÓN: Log del estado HTTP ---
        console.log("[WooCommerce Service] Status de la respuesta:", response.status, response.statusText);

        // --- DEPURACIÓN: Leer la respuesta como texto crudo primero ---
        const textData = await response.text();
        console.log("[WooCommerce Service] Respuesta RAW (primeros 500 caracteres):", textData.substring(0, 500));

        if (!response.ok) {
            // Si hay un error, el `textData` probablemente contenga el mensaje de error HTML o de texto.
            throw new Error(`La API de WooCommerce respondió con estado ${response.status}: ${textData}`);
        }

        // Si la respuesta está vacía, no intentar parsear JSON.
        if (!textData) {
            return [];
        }
        
        // Parsear el JSON solo si la respuesta fue exitosa y no está vacía.
        const jsonData = JSON.parse(textData);
        return jsonData;

    } catch (error: any) {
        console.error("[WooCommerce Service] Fallo en la llamada a la API:", error);
        // Re-lanzar un error más genérico para el cliente.
        throw new Error(`Error de conexión con WooCommerce: ${error.message}`);
    }
}

/**
 * Fetches recent orders from the WooCommerce API.
 * @returns A promise that resolves to an array of order objects.
 */
export async function fetchWooCommerceOrders(): Promise<any[]> {
    try {
        // Fetch the last 100 orders of any status, sorted by most recent date
        const orders = await getWooCommerceApi('orders?per_page=100&status=any&orderby=date&order=desc');
        // Asegurarse de que siempre retornamos un array
        return Array.isArray(orders) ? orders : [];
    } catch (error: any) {
        console.error("[fetchWooCommerceOrders] Error:", error.message);
        // On error, return an empty array to prevent the frontend from crashing.
        // The error will be handled and toasted on the client-side.
        throw error; // Re-lanzar para que el cliente pueda manejar el error y mostrarlo.
    }
}

/**
 * Updates the status of a specific order in WooCommerce.
 * @param orderId The ID of the order to update.
 * @param status The new status for the order.
 * @returns A promise that resolves to an object indicating success or failure.
 */
export async function updateWooCommerceOrderStatus(orderId: number, status: string): Promise<{ success: boolean; message?: string; order?: any; }> {
    if (!orderId || !status) {
        return { success: false, message: 'ID de pedido o estado no válido.' };
    }

    try {
        const updatedOrder = await getWooCommerceApi(`orders/${orderId}`, {
            method: 'PUT',
            body: JSON.stringify({ status }),
        });
        return { success: true, order: updatedOrder };
    } catch (error: any) {
        console.error(`[updateWooCommerceOrderStatus] Error updating order ${orderId}:`, error.message);
        return { success: false, message: error.message };
    }
}
