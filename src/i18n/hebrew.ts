import type { MapFilterOptions } from '@/services/mapFilter.service';

// Display labels only. Queries, stored enum values and contributed text retain their original values.
const hebrew: Record<string, string> = {
  'Use my location': 'המיקום שלי',
  'Open navigation menu': 'פתיחת תפריט ניווט',
  'Map': 'מפה',
  'View Map': 'פתיחת המפה',
  'Admin Panel': 'לוח ניהול',
  'Profile': 'פרופיל',
  'View Profile': 'פתיחת הפרופיל',
  'Add Spot': 'הוספת ספוט',
  'Add New Spot': 'הוספת ספוט חדש',
  'You need to login to add a spot': 'יש להתחבר כדי להוסיף ספוט',
  'Login': 'התחברות',
  'Login to your account': 'התחברות לחשבון',
  'Register': 'הרשמה',
  'Create a new account': 'יצירת חשבון חדש',
  'Logout': 'התנתקות',
  'Switch to dark mode': 'מעבר למצב כהה',
  'Switch to light mode': 'מעבר למצב בהיר',
  'Location permission denied. To try again, allow location access in your browser settings.': 'הגישה למיקום נדחתה. כדי לנסות שוב, יש לאפשר גישה למיקום בהגדרות הדפדפן.',
  'Location request timed out. You can try again or keep browsing.': 'תם הזמן לאיתור המיקום. אפשר לנסות שוב או להמשיך לגלוש.',
  'Device location is unavailable. You can keep browsing.': 'מיקום המכשיר אינו זמין. אפשר להמשיך לגלוש.',
  'Requesting device location…': 'מאתרים את מיקום המכשיר…',
  'Device location enabled for this session.': 'מיקום המכשיר זמין לגלישה הנוכחית.',
  'Skate Spots': 'ספוטים לסקייט',
  'Close skate spots': 'סגירת רשימת הספוטים',
  'Search & Discover': 'חיפוש וגילוי',
  'Search names, descriptions, and tags': 'חיפוש לפי שמות, תיאורים ותגיות',
  'Search spots': 'חיפוש ספוטים',
  'Hide Filters': 'הסתרת מסננים',
  'Show Filters': 'הצגת מסננים',
  'Type': 'סוג',
  'All Types': 'כל הסוגים',
  'Parks Only': 'סקייטפארקים בלבד',
  'Street Only': 'ספוטים ברחוב בלבד',
  'Size': 'גודל',
  'Level': 'רמה',
  'Levels': 'רמות',
  'Tags': 'תגיות',
  'Distance Filter': 'סינון לפי מרחק',
  'Clear Filters': 'ניקוי מסננים',
  'No spots found matching your filters.': 'לא נמצאו ספוטים שמתאימים למסננים.',
  'Logged out successfully': 'התנתקת בהצלחה',
  'Clear All Filters': 'ניקוי כל המסננים',
  'Active Filters:': 'מסננים פעילים:',
  'Loading spots...': 'טוענים ספוטים…',
  'Spots': 'ספוטים',
  'Park': 'סקייטפארק',
  'Street': 'רחוב',
  'Street Spot': 'ספוט רחוב',
  'Tiny': 'זעיר',
  'Small': 'קטן',
  'Medium': 'בינוני',
  'Large': 'גדול',
  'Huge': 'ענק',
  'All Levels': 'כל הרמות',
  'Beginner': 'מתחילים',
  'Intermediate': 'בינוניים',
  'Expert': 'מתקדמים',
  'Unknown': 'לא ידוע',
  'Rail': 'מעקה',
  'Ledge': 'לדג׳',
  'Stairs': 'מדרגות',
  'Manual Pad': 'משטח מנואל',
  'Bank': 'בנק',
  'Quarter Pipe': 'קוורטר פייפ',
  'Half Pipe': 'האף פייפ',
  'Bowl': 'בול',
  'Pool': 'בריכה',
  'Pyramid': 'פירמידה',
  'Hubba': 'האבה',
  'Flatbar': 'מעקה שטוח',
  'Kicker': 'קיקר',
  'Spine': 'ספיין',
  'Funbox': 'פאנבוקס',
  'DIY': 'בנייה עצמית',
  'Mini Ramp': 'מיני רמפה',
  'Change Map Style': 'שינוי סגנון המפה',
  'Toggle Sidebar': 'פתיחה או סגירה של רשימת הספוטים',
  'Your Location': 'המיקום שלך',
  'Try again': 'נסו שוב',
  'Error:': 'שגיאה:',
  'Unable to load skateparks': 'לא הצלחנו לטעון את הספוטים',
  'Loading Interactive Map...': 'טוענים את המפה…',
  'View Details': 'הצגת פרטים',
  'Zoom in': 'הגדלה',
  'Zoom out': 'הקטנה',
};

export function translateHebrew(text: string): string {
  return Object.hasOwn(hebrew, text) ? hebrew[text] : text;
}

export function mapResultsHebrew(total: number, filtered: number) {
  return filtered === total ? `כל הספוטים (${total})` : `${filtered} מתוך ${total} ספוטים`;
}

export function mapFilterSummaryHebrew(filters: MapFilterOptions): string[] {
  const summary: string[] = [];
  if (filters.searchTerm.trim()) summary.push(`"${filters.searchTerm}"`);
  if (filters.typeFilter !== 'all') {
    summary.push(translateHebrew(filters.typeFilter === 'park' ? 'Parks Only' : 'Street Only'));
  }
  if (filters.sizeFilter.length) summary.push(`גדלים: ${filters.sizeFilter.length}`);
  if (filters.levelFilter.length) {
    summary.push(filters.levelFilter.includes('All Levels')
      ? translateHebrew('All Levels') : `רמות: ${filters.levelFilter.length}`);
  }
  if (filters.tagFilter.length) summary.push(`תגיות: ${filters.tagFilter.length}`);
  if (filters.distanceFilterEnabled) summary.push(`עד ${filters.distanceFilter} ק״מ`);
  const [min, max] = filters.ratingFilter;
  if (min > 0 || max < 5) summary.push(`כוכבים: ${min}–${max}`);
  return summary;
}
