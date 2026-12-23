export type Role = 'resident' | 'organizer' | 'admin'
export type Moderation = 'pending' | 'approved' | 'rejected'
export interface UserProfile { uid: string; name: string; email: string; role: Role; organizerStatus: 'none'|'pending'|'verified'|'rejected'; locality: string; interests: string[]; createdAt: number }
export interface EventItem { id: string; title: string; titleKey: string; description: string; category: string; venue: string; locality: string; lat: number; lng: number; startAt: number; endAt: number; fee: number; posterUrl: string; organizerId: string; organizerName: string; moderation: Moderation; lifecycleOverride: ''|'rescheduled'|'cancelled'; rsvpCount: number; sample?: boolean; createdAt: number }
export interface NotificationItem { id: string; uid: string; title: string; body: string; type: string; read: boolean; createdAt: number }
export const CATEGORIES = ['Cultural','Religious','Educational','Sports','Community']
export const LOCALITIES: Record<string,{lat:number;lng:number}> = {
  'Sahakarnagar, Bengaluru': { lat: 13.0650, lng: 77.5880 },
  'Yelahanka, Bengaluru': { lat: 13.1007, lng: 77.5963 },
  'Jakkur, Bengaluru': { lat: 13.0770, lng: 77.6060 },
  'Maddur': { lat: 12.5850, lng: 77.0460 },
}
export function haversineKm(aLat:number,aLng:number,bLat:number,bLng:number){
  const R=6371, dLat=(bLat-aLat)*Math.PI/180, dLng=(bLng-aLng)*Math.PI/180
  const h=Math.sin(dLat/2)**2+Math.cos(aLat*Math.PI/180)*Math.cos(bLat*Math.PI/180)*Math.sin(dLng/2)**2
  return 2*R*Math.asin(Math.sqrt(h))
}
export function lifecycle(e:EventItem, now=Date.now()):string{
  if(e.moderation==='pending') return 'Pending'
  if(e.moderation==='rejected') return 'Rejected'
  if(e.lifecycleOverride==='cancelled') return 'Cancelled'
  if(now>e.endAt) return 'Completed'
  if(now>=e.startAt) return 'Ongoing'
  if(e.lifecycleOverride==='rescheduled') return 'Rescheduled'
  return 'Upcoming'
}
export const fmtDate=(ms:number)=>new Date(ms).toLocaleString('en-IN',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
export const DEMO_ACCOUNTS=[
  {role:'Resident',email:'resident@locality.demo',password:'Locality@123'},
  {role:'Organizer',email:'organizer@locality.demo',password:'Locality@123'},
  {role:'Administrator',email:'admin@locality.demo',password:'Locality@123'},
]
