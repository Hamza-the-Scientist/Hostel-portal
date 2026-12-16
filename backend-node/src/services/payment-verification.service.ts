/**
 * PaymentVerificationService abstraction.
 * Allows plugging in a real payment gateway provider later (e.g. 1Link / Kuickpay / JazzCash)
 * without changing controller or UI contracts.
 */
export interface PaymentVerificationInput {
  challanId: number;
  amount: number;
  transactionReference: string;
  paymentDate?: Date;
  notes?: string | null;
  verifiedByUserId: number;
  gatewayPayload?: Record<string, unknown> | null;
}

export interface PaymentVerificationResult {
  verified: boolean;
  paymentMethod: 'Manual' | 'Gateway';
  transactionReference: string;
  verifiedAt: Date;
  verifiedBy: number;
  gatewayPayload: string | null;
}

export interface PaymentVerificationService {
  readonly method: 'Manual' | 'Gateway';
  verify(input: PaymentVerificationInput): Promise<PaymentVerificationResult>;
}

/**
 * Manual admin verification provider (used when admin verifies a bank/challan receipt manually).
 *
 * Future gateway integration:
 *   export class GatewayVerificationProvider implements PaymentVerificationService {
 *     readonly method = 'Gateway' as const;
 *     async verify(input: PaymentVerificationInput): Promise<PaymentVerificationResult> {
 *       // Call gateway transaction-status API with input.transactionReference,
 *       // validate signature/amount, and return verified result + raw gatewayPayload.
 *     }
 *   }
 */
export class ManualVerificationProvider implements PaymentVerificationService {
  readonly method = 'Manual' as const;

  async verify(input: PaymentVerificationInput): Promise<PaymentVerificationResult> {
    const ref = (input.transactionReference || '').trim();
    if (!ref) {
      throw { status: 400, message: 'Receipt or transaction reference number is required.' };
    }
    return {
      verified: true,
      paymentMethod: 'Manual',
      transactionReference: ref,
      verifiedAt: new Date(),
      verifiedBy: input.verifiedByUserId,
      gatewayPayload: input.gatewayPayload ? JSON.stringify(input.gatewayPayload) : null,
    };
  }
}
