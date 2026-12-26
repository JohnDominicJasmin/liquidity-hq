'use client';
import { createContext } from 'react';
import type { HolidayRegion } from '@/lib/session';

/* ROW 188: THE MARKET HOLIDAYS AS THE SERVER SAW THEM AT THE REQUEST, for the session card's first frame. /briefing renders per request (its
   layout reads the language cookie), so it can say whether today is a holiday; the card then draws its holiday row in the first frame and does not
   grow by that row when its clock starts. The card's first render uses this value, never its own clock (React would report a mismatch around
   midnight UTC); once the clock runs it works the holidays out itself, so a page left open past midnight, or a layout kept while navigating,
   corrects itself. Null (no provider, e.g. /hours, which is static): the card behaves exactly as before. */
export type ServerHoliday = { region: HolidayRegion; name: string };
export const ServerHolidaysContext = createContext<ServerHoliday[] | null>(null);

export default function ServerHolidays({ holidays, children }: { holidays: ServerHoliday[]; children: React.ReactNode }) {
  return <ServerHolidaysContext.Provider value={holidays}>{children}</ServerHolidaysContext.Provider>;
}
