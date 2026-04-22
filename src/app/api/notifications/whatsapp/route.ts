
import { NextResponse } from 'next/server';
import { sendAssignmentWhatsApp, type SendAssignmentWhatsAppInput } from '@/ai/flows/send-assignment-whatsapp-flow';

export async function POST(request: Request) {
  try {
    const body: SendAssignmentWhatsAppInput = await request.json();
    
    if (!body.to || !body.contentVariables) {
      return NextResponse.json({ success: false, message: 'Invalid input: "to" and "contentVariables" are required.' }, { status: 400 });
    }

    const result = await sendAssignmentWhatsApp(body);

    if (result.success) {
      return NextResponse.json(result, { status: 200 });
    } else {
      console.error("[API/whatsapp] Flow returned an error:", result.message);
      return NextResponse.json({ success: false, message: result.message }, { status: 500 });
    }
  } catch (error: any) {
    console.error('[API/notifications/whatsapp] Unhandled Error:', error);
    return NextResponse.json({ success: false, message: error.message || 'An unexpected server error occurred.' }, { status: 500 });
  }
}
