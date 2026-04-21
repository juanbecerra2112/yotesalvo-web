import { runTransaction, doc, Firestore } from 'firebase/firestore';
import { format } from 'date-fns';

const companyPrefixes: Record<string, string> = {
  'YOTESALVO.CL': 'YTS',
  'ACE SEGUROS S.A.': 'ACE',
  // Add other company prefixes here
};

/**
 * Generates a unique, sequential, and human-readable ID for a service expediente,
 * based on the company and the current date, using a secure Firestore transaction.
 *
 * @param firestore - The Firestore instance.
 * @param companyId - The ID of the company document in Firestore.
 * @param companyName - The name of the company to generate the prefix for.
 * @returns A promise that resolves to the formatted expediente ID string (e.g., "YTS-240726-001").
 */
export async function generateExpedienteId(firestore: Firestore, companyId: string, companyName: string): Promise<string> {
  // 1. Determine prefix
  const prefix = companyPrefixes[companyName.toUpperCase()] || 'SRV';

  // 2. Format date and get company doc reference
  const date = new Date();
  const dateStr = format(date, 'yyMMdd');
  const companyRef = doc(firestore, 'companies', companyId);

  try {
    // 3. Run the transaction
    const newCount = await runTransaction(firestore, async (transaction) => {
      const companyDoc = await transaction.get(companyRef);

      if (!companyDoc.exists()) {
        throw new Error(`Company with ID ${companyId} does not exist.`);
      }

      const companyData = companyDoc.data();
      const lastDate = companyData.lastCounterDate;
      const currentCount = companyData.dailyCount || 0;

      if (lastDate === dateStr) {
        // Same day, increment count
        const nextCount = currentCount + 1;
        transaction.update(companyRef, { dailyCount: nextCount });
        return nextCount;
      } else {
        // New day, reset count to 1 and update date
        transaction.update(companyRef, { dailyCount: 1, lastCounterDate: dateStr });
        return 1;
      }
    });

    // 4. Format the final ID
    const paddedCount = String(newCount).padStart(3, '0');
    return `${prefix}-${dateStr}-${paddedCount}`;

  } catch (error) {
    console.error("Transaction to generate expediente ID failed: ", error);
    // As a fallback, generate a non-sequential ID to prevent total failure
    return `${prefix}-${dateStr}-${Date.now().toString().slice(-4)}`;
  }
}
