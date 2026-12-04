import {
  LayoutDashboard, Sparkles, Users, Map, PhoneCall, ClipboardList, FileSignature, HardHat, Route, Truck, Warehouse, Scale, Factory,
  CalendarClock, Package, ChartPie, Wrench, Handshake, Landmark, ChartLine, TriangleAlert, BellRing, Settings, ScrollText, Circle, type LucideIcon,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard, Sparkles, Users, Map, PhoneCall, ClipboardList, FileSignature, HardHat, Route, Truck, Warehouse, Scale, Factory,
  CalendarClock, Package, ChartPie, Wrench, Handshake, Landmark, ChartLine, TriangleAlert, BellRing, Settings, ScrollText,
};
export const iconFor = (name: string): LucideIcon => ICONS[name] ?? Circle;
