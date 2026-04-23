
'use server';

// BYPASS SSL PARA WOOCOMMERCE - Ignorar error de cadena de certificado en Next.js
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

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
        console.log("[WooCommerce Service] Intentando conectar a:", urlWithAuth.replace(WC_SECRET, '***SECRET***'));

        const response = await fetch(urlWithAuth, {
            ...options,
            headers,
            cache: 'no-store'
        });
        
        console.log("[WooCommerce Service] Status de la respuesta:", response.status, response.statusText);

        const textData = await response.text();
        console.log("[WooCommerce Service] Respuesta RAW (primeros 500 caracteres):", textData.substring(0, 500));

        if (textData.trim().startsWith('<!DOCTYPE') || textData.trim().startsWith('<html')) {
            console.error("❌ WOOCOMMERCE DEVOLVIÓ HTML EN LUGAR DE JSON. Extracto de la página:", textData.substring(0, 1000));
            throw new Error("El servidor de la tienda bloqueó la petición y devolvió una página web. Revisa la consola del servidor.");
        }

        if (!textData) {
            if (!response.ok) {
                 throw new Error(`La API de WooCommerce respondió con estado ${response.status} y cuerpo vacío.`);
            }
            return [];
        }
        
        let jsonData;
        try {
          jsonData = JSON.parse(textData);
        } catch (parseError) {
          console.error("❌ ERROR AL PARSEAR JSON:", textData.substring(0, 500));
          throw new Error("Respuesta inválida del servidor (no es JSON válido).");
        }
        
        if (!response.ok) {
            console.error("❌ WOOCOMMERCE DEVOLVIÓ UNA RESPUESTA NO-OK:", jsonData);
            const errorMessage = jsonData.message || `WooCommerce respondió con estado ${response.status}`;
            throw new Error(errorMessage);
        }

        // For GET requests on the main orders endpoint, we MUST receive an array.
        if (path.startsWith('orders?') && !Array.isArray(jsonData)) {
            console.error("❌ WOOCOMMERCE DEVOLVIÓ UN ERROR O FORMATO INESPERADO (NO ES UN ARRAY):", jsonData);
            const errorMessage = jsonData.message || "La API de WooCommerce no devolvió la lista de pedidos esperada.";
            throw new Error(errorMessage);
        }
        
        const sanitizeOrder = (order: any) => {
            if (!order || typeof order !== 'object') return order;
            return {
                id: order.id,
                status: order.status,
                total: String(order.total || '0'),
                date_created: String(order.date_created),
                payment_method_title: order.payment_method_title,
                customer_ip_address: order.customer_ip_address,
                billing: {
                    first_name: order.billing?.first_name || '',
                    last_name: order.billing?.last_name || '',
                    email: order.billing?.email || '',
                    phone: order.billing?.phone || '',
                    rut: order.billing?.rut || '',
                    company: order.billing?.company || '',
                },
                shipping: {
                    address_1: order.shipping?.address_1 || '',
                    note: order.shipping?.note || ''
                },
                line_items: Array.isArray(order.line_items) ? order.line_items.map((item: any) => ({
                    name: item.name,
                    total: item.total,
                    meta_data: Array.isArray(item.meta_data) ? item.meta_data.map((meta: any) => ({
                        key: meta.key,
                        value: meta.value
                    })) : []
                })) : []
            };
        };

        if (Array.isArray(jsonData)) {
            return jsonData.map(sanitizeOrder);
        } 
        
        if (typeof jsonData === 'object' && jsonData !== null) {
            return sanitizeOrder(jsonData);
        }

        return jsonData;

    } catch (error: any) {
        console.error("[WooCommerce Service] CRASH EN LA SERVER ACTION:", error);
        throw new Error(error.message || 'El servidor falló al procesar los pedidos.');
    }
}

/**
 * Fetches recent orders from the WooCommerce API.
 * @returns A promise that resolves to an array of order objects.
 */
export async function fetchWooCommerceOrders(): Promise<any[]> {
    try {
        const orders = await getWooCommerceApi('orders?per_page=100&status=any&orderby=date&order=desc');
        return Array.isArray(orders) ? orders : [];
    } catch (error: any) {
        console.error("[fetchWooCommerceOrders] Error:", error.message);
        throw error;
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
