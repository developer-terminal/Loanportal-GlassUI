import mongoose, { Schema, Document, Model, Types } from "mongoose";
import type { WorkflowStatus } from "@/types";
import { DEFAULT_FINANCIAL_YEAR } from "@/lib/financial-year";

export interface IStatusHistoryItem {
  fromStatus: string;
  toStatus: string;
  changedBy: Types.ObjectId;
  changedByName?: string;
  remarks?: string;
  timestamp: Date;
}

export interface ICibilProof {
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  uploadedAt: Date;
}

export interface IBankLoginEntry {
  _id?: Types.ObjectId;
  bankName: string;
  loggedInDate: string;
  applicationNumber: string;
  decision: "Pending" | "Approved" | "Rejected";
}

export interface ILoanApplication extends Document {
  sdmId: string;
  studentName: string;
  contactNumber: string;
  email?: string;
  state?: string;
  pincode?: string;
  residentialAddress?: string;
  country: string;
  universityCollege?: string;
  course: string;
  courseDuration?: string;
  loanAmount: number;
  neetScore?: number | null;
  coApplicantRelation?: string;
  coApplicantDetails?: string;
  parentName?: string;
  motherName?: string;
  cibilScore?: number | null;
  motherCibilScore?: number | null;
  studentCibilScore?: number | null;
  cibilProof?: ICibilProof | null;
  bankLogins?: IBankLoginEntry[];
  branchId: Types.ObjectId;
  counselorName?: string;
  intakeMonth?: string;
  intakeYear?: number;
  financialYear: number;
  parentGuardianIncomeSource?: string;
  currentStage: string;
  status: WorkflowStatus;
  statusHistory: IStatusHistoryItem[];
  branchRemarks?: string;
  adminRemarks?: string;
  isHistorical?: boolean;
  adminReviewed?: boolean;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const LoanApplicationSchema = new Schema<ILoanApplication>(
  {
    sdmId: {
      type: String,
      required: [true, "SDM ID is required"],
      trim: true,
      index: true,
    },
    studentName: {
      type: String,
      required: [true, "Student name is required"],
      trim: true,
      maxlength: [120, "Student name cannot exceed 120 characters"],
      index: true,
    },
    contactNumber: {
      type: String,
      required: [true, "Contact number is required"],
      trim: true,
      index: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
      index: true,
    },
    state: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },
    pincode: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },
    residentialAddress: {
      type: String,
      trim: true,
      default: "",
    },
    country: {
      type: String,
      required: [true, "Country is required"],
      trim: true,
      index: true,
    },
    universityCollege: {
      type: String,
      trim: true,
      default: "",
    },
    course: {
      type: String,
      required: [true, "Course is required"],
      trim: true,
    },
    courseDuration: {
      type: String,
      trim: true,
      default: "",
    },
    loanAmount: {
      type: Number,
      required: [true, "Loan amount required is required"],
      min: [0, "Loan amount cannot be negative"],
    },
    neetScore: {
      type: Number,
      default: null,
      min: 0,
      max: 720,
    },
    coApplicantRelation: {
      type: String,
      trim: true,
      default: "",
    },
    coApplicantDetails: {
      type: String,
      trim: true,
      default: "",
    },
    parentName: {
      type: String,
      trim: true,
      default: "",
    },
    motherName: {
      type: String,
      trim: true,
      default: "",
    },
    cibilScore: {
      type: Number,
      default: null,
      min: [0, "CIBIL score cannot be less than 0"],
      max: [900, "CIBIL score cannot exceed 900"],
    },
    motherCibilScore: {
      type: Number,
      default: null,
      min: [0, "Mother CIBIL score cannot be less than 0"],
      max: [900, "Mother CIBIL score cannot exceed 900"],
    },
    studentCibilScore: {
      type: Number,
      default: null,
      min: [0, "Student CIBIL score cannot be less than 0"],
      max: [900, "Student CIBIL score cannot exceed 900"],
    },
    cibilProof: {
      type: {
        fileName: { type: String, trim: true, required: true },
        mimeType: { type: String, trim: true, required: true },
        size: { type: Number, required: true },
        dataUrl: { type: String, required: true },
        uploadedAt: { type: Date, default: Date.now },
      },
      default: null,
    },
    bankLogins: [
      {
        bankName: { type: String, trim: true, default: "" },
        loggedInDate: { type: String, trim: true, default: "" },
        applicationNumber: { type: String, trim: true, default: "" },
        decision: {
          type: String,
          enum: ["Pending", "Approved", "Rejected"],
          default: "Pending",
        },
      },
    ],
    branchId: {
      type: Schema.Types.ObjectId,
      ref: "Branch",
      required: [true, "Branch reference is required"],
      index: true,
    },
    counselorName: {
      type: String,
      trim: true,
      default: "",
      maxlength: [100, "Counselor name cannot exceed 100 characters"],
    },
    intakeMonth: {
      type: String,
      trim: true,
      default: "September",
    },
    intakeYear: {
      type: Number,
      default: () => new Date().getFullYear(),
      min: [2000, "Invalid intake year"],
      max: [2100, "Invalid intake year"],
    },
    financialYear: {
      type: Number,
      default: DEFAULT_FINANCIAL_YEAR,
      min: [2026, "Financial year cannot be earlier than 2026"],
      max: [2100, "Invalid financial year"],
      index: true,
    },
    parentGuardianIncomeSource: {
      type: String,
      trim: true,
      default: "Family / Co-Applicant",
    },
    currentStage: {
      type: String,
      required: [true, "Current stage is required"],
      trim: true,
      default: "Initial Inquiry",
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: [
          "New Lead",
          "In Process",
          "Logged in",
          "Sanctioned",
          "Disbursed",
          "Deffered",
          "No response",
          "Rejected",
          "Closed",
          "Pending",
          "Under Review",
          "Approved",
          "Completed",
          "On Hold",
        ],
        message: "Invalid workflow status",
      },
      default: "New Lead",
      index: true,
    },
    statusHistory: [
      {
        fromStatus: { type: String, required: true },
        toStatus: { type: String, required: true },
        changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        changedByName: { type: String, default: "" },
        remarks: { type: String, default: "" },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    branchRemarks: {
      type: String,
      default: "",
      trim: true,
    },
    adminRemarks: {
      type: String,
      default: "",
      trim: true,
    },
    isHistorical: {
      type: Boolean,
      default: false,
      index: true,
    },
    adminReviewed: {
      type: Boolean,
      default: false,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Creator user ID is required"],
      index: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for high-frequency search, filtering, and server-side pagination at 50,000+ scale
LoanApplicationSchema.index({ createdAt: -1, _id: -1 });
LoanApplicationSchema.index({ financialYear: 1, createdAt: -1, _id: -1 });
LoanApplicationSchema.index({ financialYear: 1, status: 1, createdAt: -1, _id: -1 });
LoanApplicationSchema.index({ branchId: 1, createdAt: -1, _id: -1 });
LoanApplicationSchema.index({ branchId: 1, status: 1, createdAt: -1, _id: -1 });
LoanApplicationSchema.index({ status: 1, createdAt: -1, _id: -1 });
LoanApplicationSchema.index({ status: 1, loanAmount: -1, _id: -1 });
LoanApplicationSchema.index({ intakeYear: 1, intakeMonth: 1, createdAt: -1 });
LoanApplicationSchema.index({ sdmId: 1 });
LoanApplicationSchema.index({ studentName: 1 });
LoanApplicationSchema.index({ contactNumber: 1 });
LoanApplicationSchema.index({ email: 1 });
LoanApplicationSchema.index({ pincode: 1 });
LoanApplicationSchema.index({ loanAmount: -1, _id: -1 });
LoanApplicationSchema.index({ branchId: 1, sdmId: 1 });

// Ensure in Next.js dev server that the model is recompiled if schema fields change
if (process.env.NODE_ENV !== "production" && mongoose.models && mongoose.models.LoanApplication) {
  delete (mongoose.models as Record<string, unknown>).LoanApplication;
}

export const LoanApplication: Model<ILoanApplication> =
  mongoose.models.LoanApplication ||
  mongoose.model<ILoanApplication>("LoanApplication", LoanApplicationSchema);
