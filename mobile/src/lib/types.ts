// Data model. Field names and shapes match the Swift app's Codable structs so
// both apps can read and write the same Firestore documents (trips/{id}).
// Swift's synthesized Decodable requires every non-optional key, and decoding
// one bad expense fails the whole trip, so keep required fields always present.

export type Category = 'Food' | 'Transportation' | 'Accommodation' | 'Activities' | 'Shopping' | 'Other';
export const CATEGORIES: Category[] = ['Food', 'Transportation', 'Accommodation', 'Activities', 'Shopping', 'Other'];

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'items';

export interface Member {
  id: string;
  name: string;
  email: string;
  profileImage?: string | null;
  isClaimed: boolean;
  claimedByUserId?: string | null;
}

export interface Share {
  user: Member;
  amount: number;
  percentage: number;
}

/** Receipt line kept with an itemized expense (new-app only; ignored by the Swift app). */
export interface ReceiptItem {
  id: string;
  name: string;
  price: number;
  qty: number;
  /** Member ids who shared this item. */
  assignees: string[];
}

export interface Expense {
  id: string;
  title: string;
  description: string; // "Payment" marks a settle-up (same marker the Swift app and Cloud Functions use)
  amount: number;
  date: Date;
  category: Category;
  paidBy: Member;
  shares: Share[];
  currencyCode?: string | null;
  addedBy?: Member | null;
  convertedAmount?: number | null;
  convertedCurrencyCode?: string | null;
  // New optional fields (unknown keys are ignored by Swift's decoder)
  splitMode?: SplitMode | null;
  /** Raw per-member inputs for exact/percent/shares, keyed by member id. */
  splitInputs?: Record<string, number> | null;
  items?: ReceiptItem[] | null;
  tax?: number | null;
  tip?: number | null;
  note?: string | null;
  createdAt?: Date | null;
}

export interface Trip {
  id: string;
  name: string;
  description: string;
  startDate?: Date | null;
  endDate?: Date | null;
  participants: Member[];
  expenses: Expense[];
  inviteCode: string;
  baseCurrencyCode: string;
  participantIds?: string[];
  emoji?: string | null;
  color?: string | null;
  createdAt?: Date | null;
  createdBy?: string | null;
}

export const isPayment = (e: Expense) => e.description === 'Payment';
