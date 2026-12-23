import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, increment, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { auth, db, storage, firebaseConfigured } from './firebase'
import { CATEGORIES, DEMO_ACCOUNTS, LOCALITIES, fmtDate, haversineKm, lifecycle, type EventItem, type NotificationItem, type UserProfile } from './types'
import { SAMPLE_EVENTS } from './samples'

type View='home'|'login'|'register'|'submit'|'organizer'|'admin'|'saved'|'notifications'|'profile'|'detail'
const errMsg=(e:unknown)=>{const m=(e as Error)?.message||String(e);return m.replace('Firebase: ','').replace(/\(auth\/[^)]+\)\.?/,'').trim()||'Something went wrong'}

function MapView({events,center,onPick,pickMode}:{events:EventItem[];center:{lat:number;lng:number};onPick?:(lat:number,lng:number)=>void;pickMode?:boolean}){
  const refEl=useRef<HTMLDivElement>(null); const mapRef=useRef<L.Map|null>(null)
  useEffect(()=>{ if(!refEl.current) return
    if(!mapRef.current){ mapRef.current=L.map(refEl.current).setView([center.lat,center.lng],12)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors'}).addTo(mapRef.current) }
    const map=mapRef.current; map.setView([center.lat,center.lng],12)
    map.eachLayer(l=>{ if(l instanceof L.Marker) map.removeLayer(l) })
    const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] as string))
    const pinIcon=(label:string,cls='')=>L.divIcon({className:`event-pin-wrap ${cls}`,html:`<div class="event-pin"><span class="event-pin-head">★</span><span class="event-pin-label">${esc(label)}</span></div>`,iconSize:[150,44],iconAnchor:[18,42],popupAnchor:[0,-40]})
    L.marker([center.lat,center.lng],{icon:pinIcon('You are here','you-pin'),zIndexOffset:1000}).addTo(map).bindPopup('<b>You / selected locality</b>')
    events.forEach(e=>L.marker([e.lat,e.lng],{icon:pinIcon(e.title),title:e.title}).addTo(map)
      .bindTooltip(`<b>${esc(e.title)}</b>`,{permanent:false,direction:'top',offset:[0,-42],className:'event-tooltip'})
      .bindPopup(`<b>${esc(e.title)}</b><br/>${esc(e.venue)}<br/>${esc(e.category)} · ${e.fee===0?'Free':'₹'+e.fee}<br/>${fmtDate(e.startAt)}`))
    const click=(ev:L.LeafletMouseEvent)=>{ if(pickMode&&onPick) onPick(ev.latlng.lat,ev.latlng.lng) }
    map.on('click',click); return ()=>{map.off('click',click)}
  },[events,center,pickMode,onPick])
  return <div ref={refEl} className="map" aria-label="Event map"/>
}

export default function App(){
  const [view,setView]=useState<View>('home'); const [user,setUser]=useState<User|null>(null)
  const [profile,setProfile]=useState<UserProfile|null>(null); const [events,setEvents]=useState<EventItem[]>(firebaseConfigured?[]:SAMPLE_EVENTS)
  const [allEvents,setAllEvents]=useState<EventItem[]>([]); const [users,setUsers]=useState<UserProfile[]>([])
  const [bookmarks,setBookmarks]=useState<string[]>([]); const [rsvps,setRsvps]=useState<Record<string,string>>({})
  const [notes,setNotes]=useState<NotificationItem[]>([]); const [selected,setSelected]=useState<EventItem|null>(null)
  const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [toast,setToast]=useState('')
  const [locality,setLocality]=useState('Sahakarnagar, Bengaluru'); const [coords,setCoords]=useState(LOCALITIES['Sahakarnagar, Bengaluru'])
  const [search,setSearch]=useState(''); const [cat,setCat]=useState('All'); const [fee,setFee]=useState('All'); const [radius,setRadius]=useState(10); const [when,setWhen]=useState('All')
  const notify=(t:string)=>{setToast(t);setTimeout(()=>setToast(''),3500)}
  const guard=()=>{ if(!firebaseConfigured){setError('Firebase is not connected yet. Add the Firebase web config (see README) to enable login, database and uploads. Sample events below are a labelled preview.');return false} return true }

  useEffect(()=>{ if(!auth){setLoading(false);return}
    return onAuthStateChanged(auth,async u=>{ setUser(u)
      if(u&&db){ try{ const s=await getDoc(doc(db,'users',u.uid))
        if(s.exists()) setProfile(s.data() as UserProfile)
        else { const demo:Record<string,{name:string;role:string;organizerStatus:string}>={'resident@locality.demo':{name:'Demo Resident',role:'resident',organizerStatus:'none'},'organizer@locality.demo':{name:'Demo Organizer',role:'organizer',organizerStatus:'verified'},'admin@locality.demo':{name:'Demo Administrator',role:'admin',organizerStatus:'none'}}
          const d=u.email?demo[u.email]:undefined
          if(d){ const p={uid:u.uid,email:u.email,...d,locality:'Sahakarnagar, Bengaluru',interests:['Cultural','Community'],createdAt:Date.now()}; await setDoc(doc(db,'users',u.uid),p); setProfile(p as UserProfile) }
          else setProfile(null) }
      }catch(e){ setError(errMsg(e)); setProfile(null) } } else setProfile(null)
      setLoading(false) })
  },[])
  useEffect(()=>{ if(!db) return
    const q=query(collection(db,'events'),where('moderation','==','approved'))
    return onSnapshot(q,s=>setEvents(s.docs.map(d=>({id:d.id,...d.data()} as EventItem))),e=>setError(errMsg(e)))
  },[])
  useEffect(()=>{ if(!db||!profile) return
    const unsubs:(()=>void)[]=[]
    if(profile.role==='admin')
      unsubs.push(onSnapshot(collection(db,'events'),s=>setAllEvents(s.docs.map(d=>({id:d.id,...d.data()} as EventItem))),e=>setError(errMsg(e))))
    if(profile.role==='organizer')
      // Rules only let an organizer read own + approved events; a whole-collection
      // listener is denied because it could match other organizers' pending events.
      unsubs.push(onSnapshot(query(collection(db,'events'),where('organizerId','==',profile.uid)),s=>setAllEvents(s.docs.map(d=>({id:d.id,...d.data()} as EventItem))),e=>setError(errMsg(e))))
    if(profile.role==='admin')
      unsubs.push(onSnapshot(collection(db,'users'),s=>setUsers(s.docs.map(d=>d.data() as UserProfile))))
    unsubs.push(onSnapshot(query(collection(db,'bookmarks'),where('uid','==',profile.uid)),s=>setBookmarks(s.docs.map(d=>d.data().eventId))))
    unsubs.push(onSnapshot(query(collection(db,'rsvps'),where('uid','==',profile.uid)),s=>{const r:Record<string,string>={};s.docs.forEach(d=>r[d.data().eventId]=d.data().status);setRsvps(r)}))
    unsubs.push(onSnapshot(query(collection(db,'notifications'),where('uid','==',profile.uid)),s=>setNotes(s.docs.map(d=>({id:d.id,...d.data()} as NotificationItem)).sort((a,b)=>b.createdAt-a.createdAt))))
    return ()=>unsubs.forEach(u=>u())
  },[profile])
  // reminders for RSVP'd events starting within 48h (deterministic id prevents duplicates)
  useEffect(()=>{ if(!db||!profile) return; const firestore=db
    Object.entries(rsvps).filter(([,s])=>s==='confirmed').forEach(([eid])=>{ const e=events.find(x=>x.id===eid)
      if(e&&e.startAt>Date.now()&&e.startAt-Date.now()<48*3600000)
        setDoc(doc(firestore,'notifications',`${profile.uid}_${eid}_reminder`),{uid:profile.uid,title:'Event reminder',body:`${e.title} starts ${fmtDate(e.startAt)} at ${e.venue}.`,type:'reminder',read:false,createdAt:Date.now()},{merge:true}).catch(()=>{}) })
  },[rsvps,events,profile])

  const withDist=useMemo(()=>events.map(e=>({...e,dist:haversineKm(coords.lat,coords.lng,e.lat,e.lng)}))
    .filter(e=>e.dist<=radius&&(cat==='All'||e.category===cat)&&(fee==='All'||(fee==='Free'?e.fee===0:e.fee>0))
      &&(search===''||`${e.title} ${e.venue} ${e.locality} ${e.category}`.toLowerCase().includes(search.toLowerCase()))
      &&(when==='All'||(when==='Today'?new Date(e.startAt).toDateString()===new Date().toDateString():when==='Weekend'?[0,6].includes(new Date(e.startAt).getDay()):e.startAt<Date.now()+7*86400000)))
    .sort((a,b)=>a.dist-b.dist),[events,coords,radius,cat,fee,search,when])

  async function sendNote(uid:string,title:string,body:string,type:string){ if(db) await addDoc(collection(db,'notifications'),{uid,title,body,type,read:false,createdAt:Date.now()}) }
  async function doLogin(email:string,password:string){ if(!guard()||!auth) return; setBusy(true);setError('')
    try{ await signInWithEmailAndPassword(auth,email,password); notify('Logged in'); setView('home') }catch(e){setError(errMsg(e))} finally{setBusy(false)} }
  async function doRegister(f:FormData){ if(!guard()||!auth||!db) return; setBusy(true);setError('')
    try{ const email=String(f.get('email')), role=String(f.get('role')) as 'resident'|'organizer'
      const cred=await createUserWithEmailAndPassword(auth,email,String(f.get('password')))
      const p:UserProfile={uid:cred.user.uid,name:String(f.get('name')),email,role,organizerStatus:role==='organizer'?'pending':'none',locality:String(f.get('locality')),interests:f.getAll('interests').map(String),createdAt:Date.now()}
      await setDoc(doc(db,'users',cred.user.uid),p); setProfile(p); notify(role==='organizer'?'Registered. Organizer verification requested.':'Registered and logged in'); setView('home')
    }catch(e){setError(errMsg(e))} finally{setBusy(false)} }
  async function toggleBookmark(e:EventItem){ if(!profile){setView('login');return} if(!guard()||!db) return
    const id=`${profile.uid}_${e.id}`
    try{ if(bookmarks.includes(e.id)){await deleteDoc(doc(db,'bookmarks',id));notify('Bookmark removed')} else {await setDoc(doc(db,'bookmarks',id),{uid:profile.uid,eventId:e.id,createdAt:Date.now()});notify('Saved to bookmarks')} }catch(err){setError(errMsg(err))} }
  async function toggleRsvp(e:EventItem){ if(!profile){setView('login');return} if(!guard()||!db) return
    const id=`${profile.uid}_${e.id}`; const cur=rsvps[e.id]
    try{ if(cur==='confirmed'){ await setDoc(doc(db,'rsvps',id),{uid:profile.uid,eventId:e.id,status:'cancelled',createdAt:Date.now()})
        await updateDoc(doc(db,'events',e.id),{rsvpCount:increment(-1)}); notify('RSVP cancelled') }
      else { await setDoc(doc(db,'rsvps',id),{uid:profile.uid,eventId:e.id,status:'confirmed',createdAt:Date.now()})
        await updateDoc(doc(db,'events',e.id),{rsvpCount:increment(1)})
        await sendNote(profile.uid,'RSVP confirmed',`You are confirmed for ${e.title} on ${fmtDate(e.startAt)}.`.replace('..','.'),'rsvp'); notify('RSVP confirmed') }
    }catch(err){setError(errMsg(err))} }
  function useGps(){ if(!navigator.geolocation){setError('Geolocation is not available in this browser. Pick a locality manually.');return}
    navigator.geolocation.getCurrentPosition(p=>{setCoords({lat:p.coords.latitude,lng:p.coords.longitude});setLocality('My location');notify('Using your GPS location')},
      ()=>setError('Location permission denied. Pick a locality manually.')) }

  if(loading) return <div className="center"><h1 className="logo">Locality</h1><p>Loading…</p></div>
  return <div>
    <header><button className="logo" onClick={()=>setView('home')}>Locality</button>
      <nav>
        <button onClick={()=>setView('home')}>Discover</button>
        {profile?.role==='organizer'&&<><button onClick={()=>setView('submit')}>Submit event</button><button onClick={()=>setView('organizer')}>Organizer</button></>}
        {profile?.role==='admin'&&<button onClick={()=>setView('admin')}>Admin</button>}
        {profile&&<><button onClick={()=>setView('saved')}>Saved</button>
        <button onClick={()=>setView('notifications')}>Notifications{notes.some(n=>!n.read)?` (${notes.filter(n=>!n.read).length})`:''}</button>
        <button onClick={()=>setView('profile')}>Profile</button></>}
        {!user?<><button onClick={()=>setView('login')}>Log in</button><button className="primary" onClick={()=>setView('register')}>Register</button></>
        :<button className="primary" onClick={async()=>{if(auth)await signOut(auth);setProfile(null);setView('home');notify('Logged out')}}>Log out ({profile?.name||user.email})</button>}
      </nav></header>
    {toast&&<div className="toast">{toast}</div>}{error&&<div className="alert" role="alert">{error}<button onClick={()=>setError('')}>×</button></div>}
    {!firebaseConfigured&&<div className="alert warn">Demo preview: Firebase project is not connected in this build, so login/database are disabled. Connect Firebase (README) and the same screens run on Auth + Firestore + Storage. Sample events are labelled.</div>}
    <main>
    {view==='home'&&<Home {...{withDist,search,setSearch,cat,setCat,fee,setFee,radius,setRadius,when,setWhen,locality,setLocality,setCoords,useGps,coords,bookmarks,rsvps,toggleBookmark,toggleRsvp,open:(e:EventItem)=>{setSelected(e);setView('detail')}}}/>}
    {view==='detail'&&selected&&<Detail e={selected} dist={haversineKm(coords.lat,coords.lng,selected.lat,selected.lng)} saved={bookmarks.includes(selected.id)} rsvp={rsvps[selected.id]} onBookmark={()=>toggleBookmark(selected)} onRsvp={()=>toggleRsvp(selected)} back={()=>setView('home')}/>}
    {view==='login'&&<Login busy={busy} onLogin={doLogin} goRegister={()=>setView('register')}/>}
    {view==='register'&&<Register busy={busy} onRegister={doRegister} goLogin={()=>setView('login')}/>}
    {view==='submit'&&profile&&<SubmitEvent profile={profile} guard={guard} notify={notify} setError={setError} done={()=>setView('organizer')}/>}
    {view==='organizer'&&profile&&<Organizer profile={profile} events={allEvents.filter(e=>e.organizerId===profile.uid)} notify={notify} setError={setError} sendNote={sendNote} goSubmit={()=>setView('submit')}/>}
    {view==='admin'&&profile?.role==='admin'&&<Admin events={allEvents} users={users} notify={notify} setError={setError} sendNote={sendNote}/>}
    {view==='saved'&&<section><h2>Saved events & RSVP history</h2>
      <h3>Bookmarks</h3>{events.filter(e=>bookmarks.includes(e.id)).map(e=><Row key={e.id} e={e} open={()=>{setSelected(e);setView('detail')}}/>)||null}
      {bookmarks.length===0&&<p className="muted">No bookmarks yet. Tap Save on any event.</p>}
      <h3>My RSVPs</h3>{Object.entries(rsvps).map(([id,s])=>{const e=events.find(x=>x.id===id);return e?<div key={id} className="row"><span>{e.title} — {fmtDate(e.startAt)}</span><b>{s}</b><button onClick={()=>toggleRsvp(e)}>{s==='confirmed'?'Cancel RSVP':'Confirm again'}</button></div>:null})}
      {Object.keys(rsvps).length===0&&<p className="muted">No RSVPs yet.</p>}</section>}
    {view==='notifications'&&<section><h2>Notifications</h2>{notes.length===0&&<p className="muted">No notifications yet.</p>}
      {notes.map(n=><div key={n.id} className={`row ${n.read?'':'unread'}`}><div><b>{n.title}</b><p>{n.body}</p><small>{fmtDate(n.createdAt)}</small></div>
      {!n.read&&<button onClick={async()=>{if(db)await updateDoc(doc(db,'notifications',n.id),{read:true})}}>Mark read</button>}</div>)}</section>}
    {view==='profile'&&profile&&<Profile profile={profile} setProfile={setProfile} notify={notify} setError={setError}/>}
    </main>
    <footer>Locality · Bengaluru & Maddur · Firebase Auth + Firestore + Storage · OpenStreetMap</footer>
  </div>
}

function Row({e,open}:{e:EventItem;open:()=>void}){return <div className="row"><span><b>{e.title}</b> · {fmtDate(e.startAt)} · {e.venue}</span><button onClick={open}>View</button></div>}
function Card({e,dist,saved,rsvp,onBookmark,onRsvp,open}:{e:EventItem;dist:number;saved:boolean;rsvp?:string;onBookmark:()=>void;onRsvp:()=>void;open:()=>void}){
  return <article className="card"><img src={e.posterUrl} alt={e.title} loading="lazy"/>
  <div className="cardBody"><div className="tags"><span>{e.category}</span><span>{lifecycle(e)}</span>{e.sample&&<span>Sample</span>}</div>
  <h3>{e.title}</h3><p className="muted">{fmtDate(e.startAt)} · {e.venue}</p>
  <p>{dist.toFixed(1)} km away · {e.fee===0?'Free entry':`₹${e.fee}`} · {e.rsvpCount} going</p>
  <div className="actions"><button className="primary" onClick={open}>Details</button>
  <button onClick={onBookmark}>{saved?'Saved ✓':'Save'}</button>
  <button onClick={onRsvp}>{rsvp==='confirmed'?'Cancel RSVP':'RSVP'}</button></div></div></article>}
function Home(p:any){return <section>
  <div className="hero"><p className="eyebrow">Bengaluru · Maddur</p><h1>Every local festival,<br/>one calm place.</h1>
  <p>Temple jathras, college fests, health camps and neighbourhood gatherings — verified, near you, and never buried in a WhatsApp forward again.</p></div>
  <div className="filters">
    <input aria-label="Search" placeholder="Search events, venues…" value={p.search} onChange={e=>p.setSearch(e.target.value)}/>
    <select aria-label="Locality" value={p.locality} onChange={e=>{p.setLocality(e.target.value);if(LOCALITIES[e.target.value])p.setCoords(LOCALITIES[e.target.value])}}>
      {Object.keys(LOCALITIES).map(l=><option key={l}>{l}</option>)}<option>My location</option></select>
    <button onClick={p.useGps}>Use my location</button>
    <select aria-label="Category" value={p.cat} onChange={e=>p.setCat(e.target.value)}><option>All</option>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select>
    <select aria-label="Date" value={p.when} onChange={e=>p.setWhen(e.target.value)}><option>All</option><option>Today</option><option>Weekend</option><option>This week</option></select>
    <select aria-label="Price" value={p.fee} onChange={e=>p.setFee(e.target.value)}><option>All</option><option>Free</option><option>Paid</option></select>
    <div className="seg">{[2,5,10].map(r=><button key={r} className={p.radius===r?'on':''} onClick={()=>p.setRadius(r)}>{r} km</button>)}</div>
  </div>
  <MapView events={p.withDist} center={p.coords}/>
  <p className="muted">{p.withDist.length} event(s) within {p.radius} km, nearest first.</p>
  {p.withDist.length===0?<div className="empty"><h3>No events match</h3><p>Try a wider radius or clear a filter.</p>
    <button onClick={()=>{p.setSearch('');p.setCat('All');p.setFee('All');p.setWhen('All');p.setRadius(10)}}>Clear filters</button></div>
  :<div className="grid">{p.withDist.map((e:any)=><Card key={e.id} e={e} dist={e.dist} saved={p.bookmarks.includes(e.id)} rsvp={p.rsvps[e.id]}
    onBookmark={()=>p.toggleBookmark(e)} onRsvp={()=>p.toggleRsvp(e)} open={()=>p.open(e)}/>)}</div>}
</section>}
function Detail({e,dist,saved,rsvp,onBookmark,onRsvp,back}:any){return <section className="detail">
  <button onClick={back}>← Back</button><img className="banner" src={e.posterUrl} alt={e.title}/>
  <div className="tags"><span>{e.category}</span><span>{lifecycle(e)}</span>{e.sample&&<span>Sample listing</span>}</div>
  <h2>{e.title}</h2><p>{e.description}</p>
  <p><b>When:</b> {fmtDate(e.startAt)} – {fmtDate(e.endAt)}<br/><b>Where:</b> {e.venue}, {e.locality} ({dist.toFixed(1)} km)<br/>
  <b>Entry:</b> {e.fee===0?'Free':`₹${e.fee}`} · <b>Organizer:</b> {e.organizerName} · <b>{e.rsvpCount} going</b></p>
  <MapView events={[e]} center={{lat:e.lat,lng:e.lng}}/>
  <div className="actions"><button className="primary" onClick={onRsvp}>{rsvp==='confirmed'?'Cancel RSVP':'Confirm RSVP'}</button>
  <button onClick={onBookmark}>{saved?'Saved ✓':'Save event'}</button>
  <a className="btn" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${e.lat},${e.lng}`}>Directions</a></div></section>}
function Login({busy,onLogin,goRegister}:any){const [email,setEmail]=useState('');const [pw,setPw]=useState('')
  return <section className="form"><h2>Log in</h2>
  <form onSubmit={e=>{e.preventDefault();onLogin(email,pw)}}>
  <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
  <label>Password<input required type="password" value={pw} onChange={e=>setPw(e.target.value)}/></label>
  <button className="primary" disabled={busy}>{busy?'Logging in…':'Log in'}</button></form>
  <p>New here? <button className="link" onClick={goRegister}>Register</button></p>
  <div className="demo"><h3>Demo accounts — one tap login</h3>
  {DEMO_ACCOUNTS.map(a=><div key={a.email} className="row"><span><b>{a.role}</b><br/>{a.email}<br/>Password: {a.password}</span>
  <button disabled={busy} onClick={()=>onLogin(a.email,a.password)}>Log in as {a.role}</button></div>)}
  <p className="muted">Demo accounts are created by the seed script in the isolated demo Firebase project. Log out from the top bar.</p></div></section>}
function Register({busy,onRegister,goLogin}:any){return <section className="form"><h2>Register</h2>
  <form onSubmit={e=>{e.preventDefault();onRegister(new FormData(e.currentTarget))}}>
  <label>Full name<input name="name" required minLength={2}/></label>
  <label>Email<input name="email" required type="email"/></label>
  <label>Password<input name="password" required type="password" minLength={6}/></label>
  <label>Locality<select name="locality">{Object.keys(LOCALITIES).map(l=><option key={l}>{l}</option>)}</select></label>
  <label>I am a<select name="role"><option value="resident">Resident</option><option value="organizer">Organizer (verification required)</option></select></label>
  <fieldset><legend>Interested categories</legend>{CATEGORIES.map(c=><label key={c} className="check"><input type="checkbox" name="interests" value={c}/>{c}</label>)}</fieldset>
  <button className="primary" disabled={busy}>{busy?'Registering…':'Register'}</button></form>
  <p>Already registered? <button className="link" onClick={goLogin}>Log in</button></p></section>}

function SubmitEvent({profile,guard,notify,setError,done}:any){
  const [coords,setCoords]=useState(LOCALITIES[profile.locality]||LOCALITIES['Sahakarnagar, Bengaluru']); const [busy,setBusy]=useState(false)
  if(profile.organizerStatus!=='verified') return <section className="form"><h2>Organizer verification</h2>
    <p>Your organizer status is <b>{profile.organizerStatus}</b>. An administrator must verify you before you can submit events.</p>
    {profile.organizerStatus!=='pending'&&<button className="primary" onClick={async()=>{if(!guard()||!db)return;await updateDoc(doc(db,'users',profile.uid),{organizerStatus:'pending'});notify('Verification requested')}}>Request verification</button>}</section>
  async function submit(f:FormData){ if(!guard()||!db) return; setBusy(true); setError('')
    try{ const title=String(f.get('title')).trim(); const start=new Date(String(f.get('start'))).getTime(); const end=new Date(String(f.get('end'))).getTime()
      if(end<=start) throw new Error('End time must be after start time')
      // Duplicate check must use queries the rules can prove readable: approved
      // events, plus this organizer's own events. A bare titleKey query could
      // match other organizers' pending/rejected events, so Firestore denies it
      // with "Missing or insufficient permissions" before the event is created.
      // Cross-organizer pending duplicates are caught in the admin dashboard.
      const [dupApproved,dupOwn]=await Promise.all([
        getDocs(query(collection(db,'events'),where('moderation','==','approved'),where('titleKey','==',title.toLowerCase()))),
        getDocs(query(collection(db,'events'),where('organizerId','==',profile.uid)))])
      const dupDocs=[...dupApproved.docs,...dupOwn.docs.filter(d=>d.data().titleKey===title.toLowerCase())]
      if(dupDocs.some(d=>new Date(d.data().startAt).toDateString()===new Date(start).toDateString()))
        throw new Error('Duplicate detected: an event with this title already exists on that date.')
      let posterUrl=String(f.get('posterUrl')||'')
      const file=f.get('poster') as File|null
      if(file&&file.size>0){ if(!storage) throw new Error('Firebase Storage is not configured. Paste a poster image URL instead.')
        const r=ref(storage,`posters/${profile.uid}/${Date.now()}-${file.name}`); await uploadBytes(r,file); posterUrl=await getDownloadURL(r) }
      if(!posterUrl) posterUrl='https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=900&q=70'
      await addDoc(collection(db,'events'),{title,titleKey:title.toLowerCase(),description:String(f.get('description')),category:String(f.get('category')),
        venue:String(f.get('venue')),locality:String(f.get('locality')),lat:coords.lat,lng:coords.lng,startAt:start,endAt:end,
        fee:Number(f.get('fee')||0),posterUrl,organizerId:profile.uid,organizerName:profile.name,moderation:'pending',lifecycleOverride:'',rsvpCount:0,createdAt:Date.now()})
      notify('Event submitted for admin review'); done()
    }catch(e){setError(errMsg(e))} finally{setBusy(false)} }
  return <section className="form wide"><h2>Submit event</h2>
  <form onSubmit={e=>{e.preventDefault();submit(new FormData(e.currentTarget))}}>
  <label>Title<input name="title" required minLength={4}/></label>
  <label>Description<textarea name="description" required rows={4}/></label>
  <div className="two"><label>Category<select name="category">{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>
  <label>Entry fee ₹ (0 = free)<input name="fee" type="number" min="0" defaultValue="0"/></label></div>
  <div className="two"><label>Starts<input name="start" required type="datetime-local"/></label>
  <label>Ends<input name="end" required type="datetime-local"/></label></div>
  <label>Venue<input name="venue" required/></label>
  <label>Locality<select name="locality">{Object.keys(LOCALITIES).map(l=><option key={l}>{l}</option>)}</select></label>
  <p className="muted">Tap the map to set the exact venue pin: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}</p>
  <MapView events={[]} center={coords} pickMode onPick={(lat,lng)=>setCoords({lat,lng})}/>
  <label>Poster upload (Firebase Storage)<input name="poster" type="file" accept="image/*"/></label>
  <label>…or poster image URL<input name="posterUrl" type="url" placeholder="https://…"/></label>
  <button className="primary" disabled={busy}>{busy?'Submitting…':'Submit for review'}</button></form></section>}
function Organizer({profile,events,notify,setError,sendNote,goSubmit}:any){
  async function change(e:EventItem,patch:Partial<EventItem>,label:string){ if(!db) return
    try{ await updateDoc(doc(db,'events',e.id),patch as any)
      const rs=await getDocs(query(collection(db,'rsvps'),where('eventId','==',e.id),where('status','==','confirmed')))
      for(const d of rs.docs) await sendNote(d.data().uid,`Event ${label}`,`${e.title}: ${label}. New time ${fmtDate((patch.startAt as number)||e.startAt)} at ${(patch.venue as string)||e.venue}.`,'update')
      notify(`Event ${label}; participants notified`) }catch(err){setError(errMsg(err))} }
  return <section><h2>Organizer dashboard</h2><p>Status: <b>{profile.organizerStatus}</b></p>
  <button className="primary" onClick={goSubmit}>Submit new event</button>
  {events.length===0&&<p className="muted">No events submitted yet.</p>}
  {events.map((e:EventItem)=><div key={e.id} className="row"><div><b>{e.title}</b><p>{fmtDate(e.startAt)} · {e.venue}</p>
    <p>Moderation: {e.moderation} · Lifecycle: {lifecycle(e)} · RSVPs: {e.rsvpCount}</p></div>
    <div className="actions">
    <button onClick={()=>{const v=prompt('New start (YYYY-MM-DDTHH:mm)',new Date(e.startAt).toISOString().slice(0,16));if(v)change(e,{startAt:new Date(v).getTime(),endAt:new Date(v).getTime()+(e.endAt-e.startAt),lifecycleOverride:'rescheduled'},'rescheduled')}}>Reschedule</button>
    <button onClick={()=>{const v=prompt('New venue',e.venue);if(v)change(e,{venue:v},'venue changed')}}>Edit venue</button>
    <button onClick={()=>{if(confirm('Cancel this event?'))change(e,{lifecycleOverride:'cancelled'},'cancelled')}}>Cancel event</button>
    </div></div>)}</section>}
function Admin({events,users,notify,setError,sendNote}:any){
  const pending=events.filter((e:EventItem)=>e.moderation==='pending')
  const dupGroups=Object.values(events.reduce((m:any,e:EventItem)=>{const k=`${e.titleKey}|${new Date(e.startAt).toDateString()}`;(m[k]=m[k]||[]).push(e);return m},{})).filter((g:any)=>g.length>1) as EventItem[][]
  async function moderate(e:EventItem,moderation:string){ if(!db) return
    try{ await updateDoc(doc(db,'events',e.id),{moderation})
      await sendNote(e.organizerId,`Event ${moderation}`,`Your event "${e.title}" was ${moderation} by the administrator.`,'moderation'); notify(`Event ${moderation}`) }catch(err){setError(errMsg(err))} }
  async function seedSamples(){ if(!db) return
    try{ for(const s of SAMPLE_EVENTS){const {id,...rest}=s; await setDoc(doc(db,'events',id),{...rest,createdAt:Date.now()})} notify('Sample events seeded') }catch(err){setError(errMsg(err))} }
  return <section><h2>Admin dashboard</h2>
  <div className="stats"><div><b>{users.length}</b><span>Users</span></div><div><b>{events.length}</b><span>Events</span></div>
  <div><b>{pending.length}</b><span>Pending review</span></div><div><b>{events.reduce((a:number,e:EventItem)=>a+(e.rsvpCount||0),0)}</b><span>Total RSVPs</span></div></div>
  <button onClick={seedSamples}>Seed labelled sample events</button>
  <h3>Organizer applications</h3>{users.filter((u:UserProfile)=>u.organizerStatus==='pending').map((u:UserProfile)=>
    <div key={u.uid} className="row"><span><b>{u.name}</b> · {u.email} · {u.locality}</span><span className="actions">
    <button className="primary" onClick={async()=>{if(db){await updateDoc(doc(db,'users',u.uid),{organizerStatus:'verified'});await sendNote(u.uid,'Organizer verified','You can now submit events on Locality.','verification');notify('Organizer verified')}}}>Verify</button>
    <button onClick={async()=>{if(db){await updateDoc(doc(db,'users',u.uid),{organizerStatus:'rejected'});await sendNote(u.uid,'Organizer application rejected','Your organizer verification was not approved.','verification')}}}>Reject</button></span></div>)}
  {users.every((u:UserProfile)=>u.organizerStatus!=='pending')&&<p className="muted">No pending organizer applications.</p>}
  <h3>Pending events</h3>{pending.length===0&&<p className="muted">Nothing awaiting review.</p>}
  {pending.map((e:EventItem)=><div key={e.id} className="row"><div><b>{e.title}</b><p>{fmtDate(e.startAt)} · {e.venue} · by {e.organizerName}</p><p>{e.description}</p></div>
    <span className="actions"><button className="primary" onClick={()=>moderate(e,'approved')}>Approve</button>
    <button onClick={()=>moderate(e,'rejected')}>Reject</button></span></div>)}
  <h3>Duplicate events</h3>{dupGroups.length===0&&<p className="muted">No duplicates detected.</p>}
  {dupGroups.map((g,i)=><div key={i} className="row"><span>{g.length} copies of “{g[0].title}” on {fmtDate(g[0].startAt)}</span>
    <button onClick={async()=>{if(!db)return;for(const extra of g.slice(1))await deleteDoc(doc(db,'events',extra.id));notify('Duplicates merged into the first listing')}}>Merge duplicates</button></div>)}
  <h3>All events</h3>{events.map((e:EventItem)=><div key={e.id} className="row"><span><b>{e.title}</b> · {e.moderation} · {lifecycle(e)} · {e.rsvpCount} RSVPs</span>
    <span className="actions"><button onClick={()=>{const v=prompt('Edit title',e.title);if(v&&db)updateDoc(doc(db,'events',e.id),{title:v,titleKey:v.toLowerCase()})}}>Edit</button>
    <button onClick={()=>{if(confirm('Delete this event?')&&db)deleteDoc(doc(db,'events',e.id))}}>Delete</button></span></div>)}
  <h3>Users</h3>{users.map((u:UserProfile)=><div key={u.uid} className="row"><span><b>{u.name}</b> · {u.email}</span>
    <select value={u.role} onChange={async ev=>{if(db)await updateDoc(doc(db,'users',u.uid),{role:ev.target.value})}}>
    <option value="resident">Resident</option><option value="organizer">Organizer</option><option value="admin">Admin</option></select></div>)}
  </section>}
function Profile({profile,setProfile,notify,setError}:any){
  return <section className="form"><h2>Profile</h2><p>{profile.email} · Role: <b>{profile.role}</b>{profile.role==='organizer'&&<> · Organizer: <b>{profile.organizerStatus}</b></>}</p>
  <form onSubmit={async e=>{e.preventDefault();if(!db)return;const f=new FormData(e.currentTarget)
    const patch={name:String(f.get('name')),locality:String(f.get('locality')),interests:f.getAll('interests').map(String)}
    try{await updateDoc(doc(db,'users',profile.uid),patch);setProfile({...profile,...patch});notify('Profile saved')}catch(err){setError(errMsg(err))}}}>
  <label>Name<input name="name" defaultValue={profile.name} required/></label>
  <label>Locality<select name="locality" defaultValue={profile.locality}>{Object.keys(LOCALITIES).map(l=><option key={l}>{l}</option>)}</select></label>
  <fieldset><legend>Interests</legend>{CATEGORIES.map(c=><label key={c} className="check"><input type="checkbox" name="interests" value={c} defaultChecked={profile.interests?.includes(c)}/>{c}</label>)}</fieldset>
  <button className="primary">Save profile</button></form>
  <button onClick={()=>{if('Notification' in window)Notification.requestPermission().then(p=>notify(`Browser notifications: ${p}`))}}>Enable browser notifications</button>
  </section>}
export { serverTimestamp }
