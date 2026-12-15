export const CUSTOMER_SUPPORT_WHATSAPP_DISPLAY = '0777042907';
export const CUSTOMER_SUPPORT_WHATSAPP_INTL = '+260 777 042 907';
export const CUSTOMER_SUPPORT_WHATSAPP_DIGITS = '260777042907';
export const CUSTOMER_SUPPORT_EMAIL = 'innocentlombe727@gmail.com';

export function normalizeZambiaWhatsAppDigits(phone?: string | null): string {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return CUSTOMER_SUPPORT_WHATSAPP_DIGITS;
  if (digits.startsWith('0')) {
    return `260${digits.slice(1)}`;
  }
  return digits;
}

export function buildWhatsAppUrl(message: string, phoneOverride?: string | null): string {
  const digits = phoneOverride
    ? normalizeZambiaWhatsAppDigits(phoneOverride)
    : CUSTOMER_SUPPORT_WHATSAPP_DIGITS;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildStoreInquiryWhatsAppUrl(
  branchName?: string | null,
  _branchPhone?: string | null
): string {
  const store = branchName || 'INNOWEAR Fashion Collection';
  return buildWhatsAppUrl(
    `Hello ${store} Support, I would like assistance with clothes, shoes, bags, or sizing from INNOWEAR Fashion Collection.`
  );
}

export function buildProductWhatsAppUrl(params: {
  productName: string;
  size?: string;
  colour?: string;
  priceZmw: number;
  branchName?: string;
  branchPhone?: string | null;
}): string {
  const variantText =
    params.size && params.colour
      ? `Size ${params.size} (${params.colour})`
      : params.size
        ? `Size ${params.size}`
        : 'available sizes';
  const branchText = params.branchName ? ` at ${params.branchName}` : '';
  return buildWhatsAppUrl(
    `Hello INNOWEAR Fashion Collection, I'm interested in "${params.productName}" (${variantText}) priced at K${params.priceZmw.toFixed(2)}${branchText}. Please confirm availability.`
  );
}

export function buildOrderWhatsAppUrl(params: {
  orderNumber: string;
  trackingNumber?: string | null;
  totalAmount?: number;
  paymentMethod?: string;
  branchName?: string;
  branchPhone?: string | null;
}): string {
  const parts = [
    `Hello INNOWEAR Fashion Collection${params.branchName ? ` (${params.branchName})` : ''},`,
    `I am checking on order ${params.orderNumber}`,
  ];
  if (params.trackingNumber) parts.push(`(Tracking: ${params.trackingNumber})`);
  if (typeof params.totalAmount === 'number') parts.push(`Total: K${params.totalAmount.toFixed(2)}`);
  if (params.paymentMethod) parts.push(`Payment: ${params.paymentMethod}`);
  parts.push('Please assist with payment/delivery update.');
  return buildWhatsAppUrl(parts.join(' '));
}

export function buildSupportMailtoUrl(subject?: string, body?: string): string {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  const qs = params.toString();
  return `mailto:${CUSTOMER_SUPPORT_EMAIL}${qs ? `?${qs}` : ''}`;
}
