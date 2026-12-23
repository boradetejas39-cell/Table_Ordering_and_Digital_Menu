const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatINR(amount, symbol = '₹') {
  const num = Math.round(Number(amount || 0));
  return `${symbol}${inrFormatter.format(num)}`;
}
