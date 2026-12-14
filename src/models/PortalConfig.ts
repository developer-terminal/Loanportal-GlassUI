import mongoose, { Schema, Document, Model } from "mongoose";
import { DEFAULT_FINANCIAL_YEAR, DEFAULT_FINANCIAL_YEARS } from "@/lib/financial-year";

export interface IPortalConfig extends Document {
  key: string;
  financialYears: number[];
  defaultFinancialYear: number;
  createdAt: Date;
  updatedAt: Date;
}

const PortalConfigSchema = new Schema<IPortalConfig>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "global",
    },
    financialYears: {
      type: [Number],
      default: () => [...DEFAULT_FINANCIAL_YEARS],
    },
    defaultFinancialYear: {
      type: Number,
      default: DEFAULT_FINANCIAL_YEAR,
    },
  },
  { timestamps: true }
);

if (process.env.NODE_ENV !== "production" && mongoose.models?.PortalConfig) {
  delete (mongoose.models as Record<string, unknown>).PortalConfig;
}

export const PortalConfig: Model<IPortalConfig> =
  mongoose.models.PortalConfig ||
  mongoose.model<IPortalConfig>("PortalConfig", PortalConfigSchema);
