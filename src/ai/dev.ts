'use server';

import { config } from 'dotenv';
config();

import '@/ai/flows/service-summary-generator-flow.ts';
import '@/ai/flows/send-report-flow.ts';
import '@/ai/flows/extract-service-from-image-flow.ts';
import '@/ai/flows/extract-service-from-text-flow.ts';
import '@/ai/flows/image-proxy-flow.ts';
import '@/ai/flows/send-assignment-email-flow.ts';
import '@/ai/flows/send-assignment-whatsapp-flow.ts';
import '@/ai/flows/send-start-service-whatsapp-flow.ts';
import '@/ai/flows/send-report-whatsapp-flow.ts';
import '@/ai/flows/create-service-from-booking-flow.ts';
import '@/ai/flows/send-assignment-notification-flow.ts';
