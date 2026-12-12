import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface ICounselor extends Document {
  name: string;
  branchId: Types.ObjectId;
  status: "active" | "inactive";
  createdAt: Date;
  updatedAt: Date;
}

const CounselorSchema = new Schema<ICounselor>(
  {
    name: {
      type: String,
      required: [true, "Counselor name is required"],
      trim: true,
      maxlength: [100, "Counselor name cannot exceed 100 characters"],
    },
    branchId: {
      type: Schema.Types.ObjectId,
      ref: "Branch",
      required: [true, "Branch assignment is required"],
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: ["active", "inactive"],
        message: "Status must be either active or inactive",
      },
      default: "active",
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

CounselorSchema.index({ branchId: 1, name: 1 });
CounselorSchema.index({ branchId: 1, status: 1, name: 1 });

export const Counselor: Model<ICounselor> =
  mongoose.models.Counselor || mongoose.model<ICounselor>("Counselor", CounselorSchema);
