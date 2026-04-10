'use server';
/**
 * @fileOverview An AI agent that fetches an image from Firebase Storage and returns it as a data URI.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getStorage, ref, getBytes, getMetadata } from 'firebase/storage';
import { initializeFirebase } from '@/firebase/config';

const ImageProxyInputSchema = z.object({
  imageUrl: z.string().url().describe("The HTTPS URL of the image in Firebase Storage."),
});
export type ImageProxyInput = z.infer<typeof ImageProxyInputSchema>;

const ImageProxyOutputSchema = z.object({
  dataUri: z.string().describe("The image encoded as a Base64 data URI."),
});
export type ImageProxyOutput = z.infer<typeof ImageProxyOutputSchema>;


export async function getImageAsDataUri(input: ImageProxyInput): Promise<ImageProxyOutput> {
  return imageProxyFlow(input);
}


const imageProxyFlow = ai.defineFlow(
  {
    name: 'imageProxyFlow',
    inputSchema: ImageProxyInputSchema,
    outputSchema: ImageProxyOutputSchema,
  },
  async ({ imageUrl }) => {
    try {
      const { storage } = initializeFirebase();
      if (!storage) {
        throw new Error("Firebase Storage is not initialized.");
      }

      // Create a storage reference from the HTTPS URL
      const storageRef = ref(storage, imageUrl);
      
      // Get the image bytes and metadata
      const [bytes, metadata] = await Promise.all([
          getBytes(storageRef),
          getMetadata(storageRef)
      ]);

      const base64String = Buffer.from(bytes).toString('base64');
      const mimeType = metadata.contentType || 'image/jpeg';
      
      const dataUri = `data:${mimeType};base64,${base64String}`;
      
      return { dataUri };

    } catch (error: any) {
      console.error("[imageProxyFlow] Error fetching image: ", error.message, error.stack);
      throw new Error(`Failed to fetch image from storage: ${error.message}`);
    }
  }
);
