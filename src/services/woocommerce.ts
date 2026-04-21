'use server';

// A simple Basic Auth encoder
const toBase64 = (str: string) => 
    typeof window === 'undefined'
        ? Buffer.from(str).toString('base64')
        : window.btoa(str);

/**
 * A generic helper function to interact with the WooCommerce API.
 * It handles authentication and basic error handling.
 * @param path The API endpoint path (e.g., 'orders').
 * @param options The standard fetch options (method, body, etc.).
 * @returns The JSON response from the API.
 */
async function getWooCommerceApi(path: string, options: RequestInit = {}) {
    const { WC_API_URL, WC_KEY, WC_SECRET } = process.env;

    if (!WC_API_URL || !WC_KEY || !WC_SECRET) {
        console.error("WooCommerce API credentials are not configured in environment variables (WC_API_URL, WC_KEY, WC_SECRET).");
        throw new Error("Credenciales de WooCommerce no configuradas.");
    }

    const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${toBase64(`${WC_KEY}:${WC_SECRET}`)}`
    };

    try {
        const response = await fetch(`${WC_API_URL}/wp-json/wc/v3/${path}`, {
            ...options,
            headers,
            // Force dynamic fetching to avoid caching issues.
            cache: 'no-store'
        });

        if (!response.ok) {
            const errorBody = await response.json();
            console.error("WooCommerce API Error:", errorBody);
            throw new Error(errorBody.message || `La solicitud falló con estado ${response.status}`);
        }

        return response.json();
    } catch (error: any) {
        console.error("Failed to fetch from WooCommerce API:", error);
        // Re-throw a more generic error for the client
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
        return orders;
    } catch (error: any) {
        console.error("[fetchWooCommerceOrders] Error:", error.message);
        // On error, return an empty array to prevent the frontend from crashing.
        // The error will be handled and toasted on the client-side.
        return [];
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
