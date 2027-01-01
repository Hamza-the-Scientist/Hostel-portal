export interface HostelSummary {
  hostelId: number;
  name: string;
  gender: string;
  location?: string;
  mainImageUrl?: string;
  totalRooms?: number;
  totalCapacity: number;
  keyAmenities: string[];
}

export interface HostelDetail {
  hostelId: number;
  name: string;
  gender: string;
  location?: string;
  description?: string;
  totalRooms?: number;
  totalCapacity: number;
  isAllocationOpen: boolean;
  images: string[];
  amenities: string[];
  eligibilitySummary: string[];
}

export interface NewsBarItemDto {
  announcementId: number;
  text: string;
  link?: string | null;
}
