"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

export interface MonthlyPipelinePoint {
  month: string;
  pipeline: number;
  disbursed: number;
}

interface PipelineChartProps {
  data: MonthlyPipelinePoint[];
}

export function PipelineChart({ data }: PipelineChartProps) {
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  if (!mounted) {
    return <div className="h-[220px] w-full animate-pulse rounded-2xl bg-black/5 dark:bg-white/5" />;
  }

  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="wineAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#881337" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#881337" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="pipelineAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#18181b" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#18181b" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(120, 113, 108, 0.2)" />
          <XAxis
            dataKey="month"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "currentColor", fontSize: 11, fontWeight: 600, opacity: 0.75 }}
            dy={6}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            tick={{ fill: "currentColor", fontSize: 11, fontWeight: 500, opacity: 0.65 }}
          />
          <Tooltip
            cursor={{ stroke: "rgba(136, 19, 55, 0.3)", strokeWidth: 1.5, strokeDasharray: "4 4" }}
            contentStyle={{
              backgroundColor: "rgba(255, 252, 250, 0.95)",
              backdropFilter: "blur(12px)",
              borderRadius: "14px",
              border: "1px solid rgba(136, 19, 55, 0.18)",
              boxShadow: "0 12px 28px -6px rgba(32, 12, 18, 0.18)",
              fontSize: "12px",
              fontWeight: 600,
              color: "#18181b",
            }}
          />
          <Area
            type="monotone"
            dataKey="pipeline"
            name="Pipeline"
            stroke="#18181b"
            strokeWidth={2.25}
            fill="url(#pipelineAreaFill)"
            dot={{ r: 3.5, fill: "#18181b", strokeWidth: 1.5, stroke: "#fff" }}
            activeDot={{ r: 5.5, fill: "#18181b", stroke: "#fff", strokeWidth: 2 }}
          />
          <Area
            type="monotone"
            dataKey="disbursed"
            name="Sanctioned / Disbursed"
            stroke="#881337"
            strokeWidth={2.5}
            fill="url(#wineAreaFill)"
            dot={{ r: 4, fill: "#881337", strokeWidth: 1.5, stroke: "#fff" }}
            activeDot={{ r: 6, fill: "#881337", stroke: "#fff", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
