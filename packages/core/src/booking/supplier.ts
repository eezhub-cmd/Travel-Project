/**
 * Booking suppliers: providers GraceLink books through and sells itself (Duffel today; Amadeus,
 * Sabre and others plug in here once their contracts are signed). A booking supplier is also a
 * normal ProviderAdapter for search, so search, normalise and health check work the same as for
 * every other connector; these extra methods cover re-pricing, ordering and cancelling.
 */
import type { AdapterContext, ProviderAdapter } from '../adapter';
import type { NormalizedOffer } from '../schema';
import type { ContactInput, PassengerInput } from './types';

/** An offer as re-checked with the supplier just before payment. */
export interface SupplierOffer {
  supplier_offer_id: string;
  amount_minor: number;
  currency: string;
  expires_at?: string;
  passenger_ids: string[];
  passenger_types: string[];
  documents_required: boolean;
  refundable?: boolean;
  changeable?: boolean;
  /** short human-readable fare rules, e.g. ["Refundable before departure (fee £50.00)"] */
  conditions: string[];
  /** first and last departure dates (YYYY-MM-DD), for passenger age and passport checks */
  first_departure: string;
  last_departure: string;
  test_mode: boolean;
  /** the offer re-normalised (times, airline, stops) */
  offer: NormalizedOffer;
}

export interface SupplierOrderInput {
  supplier_offer_id: string;
  amount_minor: number;
  currency: string;
  passengers: (PassengerInput & { supplier_passenger_id: string })[];
  contact: ContactInput;
  /** GraceLink booking reference, stored with the supplier order */
  reference: string;
}

export interface SupplierOrder {
  order_id: string;
  /** airline booking reference (PNR) */
  booking_reference: string;
  tickets: { number: string; passenger_index: number }[];
  amount_minor: number;
  currency: string;
  cancelled: boolean;
  test_mode: boolean;
}

export interface CancelQuote {
  quote_id: string;
  /** the supplier order this quote cancels */
  order_id: string;
  refund_minor: number;
  currency: string;
  /** where the supplier sends the refund (e.g. "balance") */
  refund_to: string;
  expires_at?: string;
}

/** Thrown when a supplier call's outcome is unknown (timeout, network error): never retry blindly. */
export class UnknownOutcomeError extends Error {}

/** Thrown when the supplier refused cleanly (nothing was booked). */
export class SupplierRefusedError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

export interface BookingSupplier {
  readonly supplier: string;
  getOffer(supplierOfferId: string, ctx: AdapterContext): Promise<SupplierOffer>;
  createOrder(input: SupplierOrderInput, ctx: AdapterContext): Promise<SupplierOrder>;
  getOrder(orderId: string, ctx: AdapterContext): Promise<SupplierOrder>;
  quoteCancel(orderId: string, ctx: AdapterContext): Promise<CancelQuote>;
  /** Confirms a cancellation quote, after checking it belongs to `orderId`. */
  confirmCancel(quoteId: string, orderId: string, ctx: AdapterContext): Promise<CancelQuote>;
}

export type BookableAdapter = ProviderAdapter & BookingSupplier;

export function isBookingSupplier(a: ProviderAdapter): a is BookableAdapter {
  return typeof (a as Partial<BookingSupplier>).createOrder === 'function' && typeof (a as Partial<BookingSupplier>).getOffer === 'function';
}
