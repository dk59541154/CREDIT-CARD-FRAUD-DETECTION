export const REQUIRED_FEATURES = [
  "V1",
  "V2",
  "V3",
  "V4",
  "V10",
  "V14",
  "V17",
  "Amount",
];

export const FEATURE_FORM_META = [
  { key: "V1", label: "V1", helper: "PCA component (anonymized)", step: "any" },
  { key: "V2", label: "V2", helper: "PCA component (anonymized)", step: "any" },
  { key: "V3", label: "V3", helper: "PCA component (anonymized)", step: "any" },
  { key: "V4", label: "V4", helper: "PCA component (anonymized)", step: "any" },
  { key: "V10", label: "V10", helper: "PCA component (anonymized)", step: "any" },
  { key: "V14", label: "V14", helper: "PCA component (anonymized)", step: "any" },
  { key: "V17", label: "V17", helper: "PCA component (anonymized)", step: "any" },
  { key: "Amount", label: "Amount ($)", helper: "Transaction amount (>= 0)", step: "0.01", min: "0" },
];

export function formatCurrency(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function exportTransactionsToCsv(transactions, filename = "fraud_predictions.csv") {
  if (!transactions || transactions.length === 0) return;

  const headers = [
    "transactionId",
    "prediction",
    "predictionLabel",
    "fraudProbability",
    "modelSource",
    "isMock",
    "source",
    "V1",
    "V2",
    "V3",
    "V4",
    "V10",
    "V14",
    "V17",
    "Amount",
    "createdAt",
  ];

  const escapeCsv = (val) => {
    const str = val === null || val === undefined ? "" : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = transactions.map((t) => {
    const f = t.inputFeatures || {};
    return [
      t.transactionId,
      t.prediction,
      t.predictionLabel,
      t.fraudProbability ?? "",
      t.modelSource || "",
      t.isMock ? "true" : "false",
      t.source || "",
      f.V1 ?? "",
      f.V2 ?? "",
      f.V3 ?? "",
      f.V4 ?? "",
      f.V10 ?? "",
      f.V14 ?? "",
      f.V17 ?? "",
      f.Amount ?? t.amount ?? "",
      t.createdAt || "",
    ]
      .map(escapeCsv)
      .join(",");
  });

  const csvContent = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
