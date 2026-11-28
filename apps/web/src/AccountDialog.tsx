import {useEffect,useRef,useState,type FormEvent} from 'react';
import {LogIn,LogOut,UserRoundPlus} from 'lucide-react';
import type {Profile} from '@infini-golf/shared';
import {post} from './api';
import {Modal} from './components';
import './account.css';

export type AccountMode='signin'|'signup'|'account';
type Props={profile:Profile;initialMode:AccountMode;onClose:()=>void;onAuthenticated:(profile:Profile,created:boolean)=>void;onSignOut:()=>Promise<void>};

export default function AccountDialog({profile,initialMode,onClose,onAuthenticated,onSignOut}:Props){
 const [mode,setMode]=useState(initialMode),[name,setName]=useState(profile.name),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [working,setWorking]=useState(false),[error,setError]=useState('');
 const pending=useRef(false),mounted=useRef(true),problem=useRef<HTMLDivElement>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(error)problem.current?.focus();},[error]);
 const changeMode=(next:AccountMode)=>{if(pending.current)return;setPassword('');setError('');setMode(next);};
 const close=()=>{if(!pending.current)onClose();};
 async function submit(event:FormEvent){
  event.preventDefault();if(pending.current)return;
  if(mode==='signup'&&name.trim().length<2){setError('Choose a display name with at least 2 characters.');return;}
  pending.current=true;setWorking(true);setError('');
  try{
   const body=mode==='signup'?{name:name.trim(),email:email.trim(),password}:{email:email.trim(),password};
   const saved=await post<Profile>(mode==='signup'?'/account/upgrade':'/account/signin',body);
   if(mounted.current){setPassword('');onAuthenticated(saved,mode==='signup');}
  }catch(reason){if(mounted.current)setError(reason instanceof TypeError?'We could not connect. Your details are still here; please try again.':(reason as Error).message);}
  finally{pending.current=false;if(mounted.current)setWorking(false);}
 }
 async function signOut(){
  if(pending.current)return;pending.current=true;setWorking(true);setError('');
  try{await onSignOut();}catch(reason){if(mounted.current)setError((reason as Error).message);}
  finally{pending.current=false;if(mounted.current)setWorking(false);}
 }
 const title=mode==='signin'?'Sign in':mode==='signup'?'Keep my progress':'Your account';
 return <Modal title={title} onClose={close}>
  <div className="account-dialog" aria-busy={working}>
   {mode==='account'?<>
    <p className="account-signed-in">Signed in as <strong>{profile.name}</strong>.</p>
    <p>Your collection and messages are saved to this account.</p>
    <button className="account-submit" disabled={working} onClick={()=>void signOut()}><LogOut size={17}/>{working?'Signing out…':'Sign out'}</button>
   </>:<>
    <p>{mode==='signin'?'Welcome back. Sign in to open your saved collection and messages.':'Create an account to keep this browser’s progress, collection and messages across devices.'}</p>
    <form onSubmit={event=>void submit(event)}>
     <fieldset disabled={working}>
      {mode==='signup'&&<label htmlFor="account-name">Display name<input id="account-name" name="name" autoComplete="nickname" required minLength={2} maxLength={40} value={name} onChange={event=>setName(event.target.value)}/></label>}
      <label htmlFor="account-email">Email<input id="account-email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={200} value={email} onChange={event=>setEmail(event.target.value)}/></label>
      <label htmlFor="account-password">Password<input key={mode} id="account-password" name="password" type="password" autoComplete={mode==='signup'?'new-password':'current-password'} required minLength={mode==='signup'?10:undefined} maxLength={200} value={password} onChange={event=>setPassword(event.target.value)} aria-describedby={mode==='signup'?'account-password-help':undefined}/></label>
      {mode==='signup'&&<p className="account-help" id="account-password-help">Use at least 10 characters. Keep your password safe; email password recovery is not available yet.</p>}
      <button className="primary account-submit" type="submit">{mode==='signup'?<UserRoundPlus size={18}/>:<LogIn size={18}/>} {working?(mode==='signup'?'Creating account…':'Signing in…'):(mode==='signup'?'Create account':'Sign in')}</button>
     </fieldset>
    </form>
    {profile.isGuest?<div className="account-switch"><span>{mode==='signup'?'Already have an account?':'New here?'}</span><button className="text-button" disabled={working} onClick={()=>changeMode(mode==='signup'?'signin':'signup')}>{mode==='signup'?'Sign in':'Keep my progress'}</button></div>:<div className="account-switch"><button className="text-button" disabled={working} onClick={()=>changeMode('account')}>Back to your account</button></div>}
    {mode==='signin'&&profile.isGuest&&<p className="account-help">Signing in opens that account’s progress. To keep this guest’s progress, choose Keep my progress.</p>}
   </>}
   {error&&<div className="account-error" ref={problem} tabIndex={-1} role="alert">{error}</div>}
  </div>
 </Modal>;
}
