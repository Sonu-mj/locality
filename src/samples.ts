import type { EventItem } from './types'
const img=(id:string)=>`https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`
const day=86400000
function ev(i:number,title:string,cat:string,venue:string,loc:string,lat:number,lng:number,inDays:number,hour:number,fee:number,photo:string,desc:string):EventItem{
  const start=Date.now()+inDays*day; const d=new Date(start); d.setHours(hour,0,0,0)
  return {id:`sample-${i}`,title,titleKey:title.toLowerCase(),description:desc,category:cat,venue,locality:loc,lat,lng,startAt:d.getTime(),endAt:d.getTime()+3*3600000,fee,posterUrl:img(photo),organizerId:'demo-organizer',organizerName:'Locality Demo Organizer',moderation:'approved',lifecycleOverride:'',rsvpCount:12+i*7,sample:true,createdAt:Date.now()}
}
export const SAMPLE_EVENTS:EventItem[]=[
 ev(1,'Sahakarnagar Cultural Evening','Cultural','Sahakarnagar Community Hall','Sahakarnagar, Bengaluru',13.0665,77.5905,2,18,0,'1492684223066-81342ee5ff30','Classical music, folk dance and local food stalls by neighbourhood artists. Sample listing for college demonstration.'),
 ev(2,'Jakkur Lake Cleanliness Drive','Community','Jakkur Lake Entrance','Jakkur, Bengaluru',13.0785,77.6045,3,7,0,'1593113598332-cd288d649433','Volunteer clean-up, tree planting and waste segregation awareness. Gloves provided. Sample listing.'),
 ev(3,'Yelahanka Tech & Career Fest','Educational','Yelahanka Convention Centre','Yelahanka, Bengaluru',13.1020,77.5980,5,10,199,'1540575467063-178a50c2df87','Student projects, startup demos and career guidance sessions. Sample listing.'),
 ev(4,'Maddur Temple Jathra','Religious','Sri Madduramma Temple','Maddur',12.5865,77.0475,6,9,0,'1514525253161-7a46d19cd819','Annual temple festival with procession, prasadam and local vendor stalls. Sample listing.'),
 ev(5,'Sahakarnagar Morning Yoga','Sports','Sahakarnagar Park','Sahakarnagar, Bengaluru',13.0640,77.5860,1,6,0,'1571019613454-1cb2f99b2d8b','Open yoga and breathing session for all age groups. Bring a mat. Sample listing.'),
 ev(6,'Maddur Farmers & Handicraft Fair','Community','Maddur Town Ground','Maddur',12.5835,77.0440,8,10,50,'1464366400600-7168b8af9bc3','Local farmers, artisans and small businesses showcase produce and crafts. Sample listing.'),
 ev(7,'Jakkur Food Street Festival','Cultural','Jakkur Main Road','Jakkur, Bengaluru',13.0755,77.6075,4,17,100,'1530103862676-de8c9debad1d','Neighbourhood food stalls, live music and family games. Sample listing.'),
 ev(8,'Free Health Checkup Camp','Community','Yelahanka Primary Health Centre','Yelahanka, Bengaluru',13.0990,77.5940,7,9,0,'1488521787991-ed7bbaae773c','Free BP, sugar and eye screening by local doctors and NGOs. Sample listing.'),
 ev(9,'Inter-College Cricket Tournament','Sports','Yelahanka Sports Ground','Yelahanka, Bengaluru',13.1040,77.6000,9,8,0,'1461896836934-ffe607ba8211','Knockout cricket tournament for college teams from North Bengaluru. Sample listing.'),
 ev(10,'Maddur Folk Music Night','Cultural','Maddur Cultural Sabha','Maddur',12.5870,77.0490,10,19,0,'1511671782779-c97d3d27a1d4','Folk songs and storytelling celebrating local heritage. Sample listing.'),
]
