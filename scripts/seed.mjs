// Creates demo accounts in YOUR Firebase project. Run AFTER enabling
// Email/Password Auth + Firestore, BEFORE deploying firestore.rules
// (rules intentionally block self-created admin/verified accounts).
// Usage: copy .env.example to .env, fill it, then: npm run seed
import { readFileSync } from 'fs'
import { initializeApp } from 'firebase/app'
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth'
import { getFirestore, doc, setDoc } from 'firebase/firestore'
const env={}; for(const l of readFileSync(new URL('../.env',import.meta.url),'utf8').split('\n')){const m=l.match(/^([^#=]+)=(.*)$/);if(m)env[m[1].trim()]=m[2].trim()}
const app=initializeApp({apiKey:env.VITE_FIREBASE_API_KEY,authDomain:env.VITE_FIREBASE_AUTH_DOMAIN,projectId:env.VITE_FIREBASE_PROJECT_ID,storageBucket:env.VITE_FIREBASE_STORAGE_BUCKET,messagingSenderId:env.VITE_FIREBASE_MESSAGING_SENDER_ID,appId:env.VITE_FIREBASE_APP_ID})
const auth=getAuth(app), db=getFirestore(app)
const accounts=[
 {name:'Demo Resident',email:'resident@locality.demo',role:'resident',organizerStatus:'none'},
 {name:'Demo Organizer',email:'organizer@locality.demo',role:'organizer',organizerStatus:'verified'},
 {name:'Demo Administrator',email:'admin@locality.demo',role:'admin',organizerStatus:'none'}]
for(const a of accounts){ let cred
  try{ cred=await createUserWithEmailAndPassword(auth,a.email,'Locality@123') }
  catch{ cred=await signInWithEmailAndPassword(auth,a.email,'Locality@123') }
  await setDoc(doc(db,'users',cred.user.uid),{uid:cred.user.uid,name:a.name,email:a.email,role:a.role,organizerStatus:a.organizerStatus,locality:'Sahakarnagar, Bengaluru',interests:['Cultural','Community'],createdAt:Date.now()})
  console.log('seeded',a.email,a.role) }
console.log('Now deploy rules: firebase deploy --only firestore:rules,storage,hosting')
console.log('Then log in as admin and click "Seed labelled sample events".')
process.exit(0)
