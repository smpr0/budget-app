import type { Metadata } from "next";
import { ForecastView } from "@/components/forecasting/forecast-view";
export const metadata: Metadata = { title: "Forecasting" };
export default function ForecastingPage() { return <ForecastView />; }
