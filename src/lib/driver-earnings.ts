// Exact parity with src/utils/driverEarnings.js
// Completed ride: (fare - airport fee) * (1 - commission) + airport fee + flat-rate credit.
// $3.00 booking fee is kept by SafeRide.

const COMMISSION_RATES = [
	{ from: "2027-04-01T00:00:00+13:00", rate: 0.15 },
	{ from: "2026-10-15T00:00:00+13:00", rate: 0.1 },
	{ from: null, rate: 0.15 },
] as const;

const BOOKING_FEE = 3.0;
const FLAT_RATE_CREDIT_RATE = 0.085;

const rateAt = (ms: number): number => {
	const match = COMMISSION_RATES.find(
		(r) => !r.from || ms >= new Date(r.from).getTime(),
	);
	return match ? match.rate : 0.15;
};

const parseMoney = (v: unknown): number =>
	parseFloat(String(v ?? "0").replace("$", "")) || 0;

const toCents = (x: number): number => Math.round((x + 1e-9) * 100) / 100;

export interface EarningBooking {
	status?: string | null;
	fare?: string | number | null;
	airport_fee?: string | number | null;
	cancellation_fee?: string | number | null;
	booked_at?: string | null;
	gst_cents?: number | null;
	driver_gst_registered?: boolean | null;
}

export const commissionRateFor = (booking: EarningBooking): number =>
	rateAt(
		booking?.booked_at ? new Date(booking.booked_at).getTime() : Date.now(),
	);

export const currentCommissionRate = (): number => rateAt(Date.now());

export const flatRateCreditOf = (booking: EarningBooking): number => {
	if (booking.status === "cancelled") return 0;
	if (
		!(Number(booking.gst_cents) > 0) ||
		booking.driver_gst_registered === true
	)
		return 0;
	const fare = parseMoney(booking.fare);
	return toCents((fare + BOOKING_FEE) * FLAT_RATE_CREDIT_RATE);
};

export const commissionOf = (booking: EarningBooking): number => {
	if (booking.status === "cancelled") return 0;
	const fare = parseMoney(booking.fare);
	const airportFee = Math.min(fare, parseMoney(booking.airport_fee));
	return toCents((fare - airportFee) * commissionRateFor(booking));
};

export const driverShareOf = (booking: EarningBooking): number => {
	if (booking.status === "cancelled")
		return parseMoney(booking.cancellation_fee);
	const fare = parseMoney(booking.fare);
	const airportFee = Math.min(fare, parseMoney(booking.airport_fee));
	const share =
		(fare - airportFee) * (1 - commissionRateFor(booking)) + airportFee;
	return toCents(share + flatRateCreditOf(booking));
};

export const isEarningBooking = (booking: EarningBooking): boolean =>
	booking.status === "completed" ||
	(booking.status === "cancelled" && !!booking.cancellation_fee);

export const formatNZD = (amount: number): string => `$${amount.toFixed(2)}`;
