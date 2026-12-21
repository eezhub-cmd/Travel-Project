/**
 * Booking suppliers shown in Admin → Suppliers. Only Duffel has a built-in adapter today; the
 * others need a commercial agreement first, and their API details come with that agreement, so
 * no endpoints are assumed here. CONFIGURATION POINT: add an adapter once access is granted.
 */
export interface SupplierInfo {
  id: string;
  name: string;
  status: 'built_in' | 'contract_required';
  products: string;
  summary: string;
  needs: string[];
  docs: string;
}

export const SUPPLIER_CATALOG: SupplierInfo[] = [
  {
    id: 'duffel', name: 'Duffel', status: 'built_in', products: 'Flights (NDC, GDS and low-cost airlines)',
    summary: 'Self-serve sign-up with a test mode straight away. GraceLink searches, re-prices, books and cancels through Duffel; tickets are paid from your Duffel balance after the customer pays you by card.',
    needs: ['An access token (Duffel dashboard → Developers → Access tokens). A token starting "duffel_test_" books test flights only.', 'For live bookings: a live token and enough money in your Duffel balance.'],
    docs: 'https://duffel.com/docs/api',
  },
  {
    id: 'amadeus', name: 'Amadeus (Enterprise)', status: 'contract_required', products: 'Flights, hotels, cars',
    summary: 'Amadeus closed its Self-Service APIs portal in July 2026. Booking needs an Amadeus Enterprise agreement; Amadeus then provides the API access, endpoints and office ID.',
    needs: ['Amadeus Enterprise agreement', 'Office ID and API credentials from Amadeus', 'Ticketing arrangement (consolidator or IATA accreditation)'],
    docs: 'https://developers.amadeus.com',
  },
  {
    id: 'sabre', name: 'Sabre', status: 'contract_required', products: 'Flights, hotels, cars',
    summary: 'Sabre APIs are available to agencies with a Sabre agreement; Sabre provides the credentials and environment details.',
    needs: ['Sabre agency agreement', 'Pseudo City Code (PCC) and API credentials from Sabre', 'Ticketing arrangement (consolidator or IATA accreditation)'],
    docs: 'https://developer.sabre.com',
  },
];
