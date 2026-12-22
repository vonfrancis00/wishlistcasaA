import {useState,useEffect,useMemo,useRef} from 'react';
import {Gift,Plus,Search,Pencil,Trash2,X,Users,Heart,PackageOpen,Check,House,Layers,SquareCheckBig,LoaderCircle} from 'lucide-react';
const primary='primary-button';
const field='w-full min-w-0 rounded-xl border border-slate-200 px-3 sm:px-4 py-3 text-base sm:text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
const secondary='min-h-11 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold hover:bg-slate-50';
const iconButton='inline-flex size-11 shrink-0 items-center justify-center rounded-lg';
const overlay='fixed inset-0 z-50 flex justify-center bg-slate-900/50 backdrop-blur-sm';
const dialog='w-full max-h-[90dvh] overflow-y-auto overscroll-contain bg-white shadow-2xl';
const centeredOverlay = overlay + ' items-center p-4';
const sheetUrl = import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL?.trim();
const refreshInterval = 5000;
const snapshotKey = 'wishlist-snapshot:' + sheetUrl;
const wishlistTypes = ['Adult', 'Kids'];

function normalizeType(value) {
  const type = String(value ?? '').trim().toLowerCase();
  if (type === 'adult' || type === 'adults') return 'Adult';
  if (type === 'kid' || type === 'kids') return 'Kids';
  return '';
}

function readLocalRecords() {
  try {
    const records = JSON.parse(localStorage.getItem('wishlists'));
    return Array.isArray(records) ? records : [];
  } catch {
    return [];
  }
}

async function requestWishlists(payload, signal) {
  const response = await fetch(sheetUrl, payload ? {
    method: 'POST',
    body: JSON.stringify(payload),
    credentials: 'omit',
  } : { signal, cache: 'no-store', credentials: 'omit' });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Check the Apps Script web app URL and access settings.');
  }
  const result = await response.json();
  if (!result.ok || !Array.isArray(result.records)) {
    throw new Error(result.error || 'The server returned an invalid wishlist.');
  }
  return result.records;
}

function readSnapshot() {
  try {
    const records = JSON.parse(sessionStorage.getItem(snapshotKey));
    return Array.isArray(records) ? records : null;
  } catch {
    return null;
  }
}

export default function App(){
 const [localRecords] = useState(readLocalRecords);
 const [snapshot] = useState(() => sheetUrl ? readSnapshot() : null);
 const [records,setRecords]=useState(() => sheetUrl ? snapshot ?? [] : localRecords);
 const [loading, setLoading] = useState(Boolean(sheetUrl && !snapshot));
 const [busy, setBusy] = useState(false);
 const [imported, setImported] = useState(false);
 const [syncError, setSyncError] = useState('');
 const [success, setSuccess] = useState(null);
 const [typeFilter, setTypeFilter] = useState('');
 const writeInProgress = useRef(false);
 const lastSave = useRef(0);
 const snapshotJson = useRef(snapshot ? JSON.stringify(snapshot) : null);
 const [search,setSearch]=useState('');const [form,setForm]=useState(null);const [deleting,setDeleting]=useState(null);const [error,setError]=useState('');const [storageError,setStorageError]=useState('');
 const acceptRecords = latest => {
   const json = JSON.stringify(latest);
   if (json === snapshotJson.current) return;
   snapshotJson.current = json;
   setRecords(latest);
   try {
     sessionStorage.setItem(snapshotKey, json);
   } catch {
     // The current list still works when session storage is unavailable.
   }
 };
 useEffect(() => {
   if (!success) return;
   const timer = setTimeout(() => setSuccess(null), 5000);
   return () => clearTimeout(timer);
 }, [success]);
 useEffect(() => {
   if (!sheetUrl || busy) return;
   const controller = new AbortController();
   let timer;
   let refreshing = false;

   const refresh = async () => {
     if (refreshing || document.hidden || writeInProgress.current) return;
     clearTimeout(timer);
     refreshing = true;
     try {
       const latest = await requestWishlists(null, controller.signal);
       if (!controller.signal.aborted && !writeInProgress.current) {
         acceptRecords(latest);
         setSyncError('');
       }
     } catch (error) {
       if (!controller.signal.aborted && !writeInProgress.current) {
         setSyncError(`Could not refresh wishlists. ${error.message}`);
       }
     } finally {
       refreshing = false;
       if (!controller.signal.aborted) {
         setLoading(false);
         timer = setTimeout(refresh, refreshInterval);
       }
     }
   };

   const delay = lastSave.current + refreshInterval - Date.now();
   if (delay > 0) timer = setTimeout(refresh, delay);
   else refresh();
   document.addEventListener('visibilitychange', refresh);
   return () => {
     controller.abort();
     clearTimeout(timer);
     document.removeEventListener('visibilitychange', refresh);
   };
 }, [busy]);
 const [showGiftNotice, setShowGiftNotice] = useState(false);
 useEffect(()=>{const close=e=>{if(e.key==='Escape' && !busy){setForm(null);setDeleting(null);setShowGiftNotice(false)}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[busy]);
 const dialogOpen=Boolean(form||deleting||showGiftNotice);
 useEffect(() => {
   if (!__WISHLIST_BUILD_VERSION__ || dialogOpen || busy) return;
   const controller = new AbortController();
   let checking = false;

   const checkForDeploy = async () => {
     if (checking || document.hidden || writeInProgress.current) return;
     checking = true;
     try {
       const response = await fetch(import.meta.env.BASE_URL + 'wishlist-version.json', {
         cache: 'no-store',
         signal: controller.signal,
       });
       if (!response.ok) return;
       const { version } = await response.json();
       if (!controller.signal.aborted && !document.hidden && !writeInProgress.current &&
           typeof version === 'string' && version && version !== __WISHLIST_BUILD_VERSION__) {
         window.location.reload();
       }
     } catch {
       // Keep the current page usable while offline or if the version check fails.
     } finally {
       checking = false;
     }
   };

   checkForDeploy();
   const timer = setInterval(checkForDeploy, 60000);
   document.addEventListener('visibilitychange', checkForDeploy);
   return () => {
     controller.abort();
     clearInterval(timer);
     document.removeEventListener('visibilitychange', checkForDeploy);
   };
 }, [busy, dialogOpen]);
 useEffect(()=>{
   if(!dialogOpen)return;
   const previousOverflow=document.body.style.overflow;
   document.body.style.overflow='hidden';
   return ()=>{document.body.style.overflow=previousOverflow};
 },[dialogOpen]);
 const open=(person)=>{setError('');setForm(person?{...person,items:[...person.items]}:{id:null,draftId:crypto.randomUUID(),name:'',items:['']})};
 const updateSheet = async payload => {
   if (writeInProgress.current) return false;
   writeInProgress.current = true;
   setBusy(true);
   setStorageError('');
   try {
     acceptRecords(await requestWishlists(payload));
     lastSave.current = Date.now();
     setSyncError('');
     return true;
   } catch (error) {
     const message = `Could not save changes. ${error.message}`;
     if (form || deleting) setError(message);
     else setStorageError(message);
     return false;
   } finally {
     writeInProgress.current = false;
     setBusy(false);
   }
 };
 const persistLocal = next => {
   try {
     localStorage.setItem('wishlists', JSON.stringify(next));
     setRecords(next);
     return true;
   } catch {
     setError('Unable to save changes to this browser.');
     return false;
   }
 };
 const save = async event => {
   event.preventDefault();
   if (busy) return;
   setError('');
   const name = form.name.trim();
   const type = normalizeType(form.type);
   const items = form.items.map(item => item.trim()).filter(Boolean);
   if (!name || !items.length) {
     setError('Enter a name and at least one wish.');
     return;
   }
   if (!type) {
     setError('Select Adult or Kids.');
     return;
   }
   const person = { id: form.id ?? form.draftId, name, items, type };
   setSuccess(null);
   if (sheetUrl) {
     if (!await updateSheet({ action: 'add', record: person })) return;
   } else {
     const next = form.id ? records.map(entry => entry.id === form.id ? person : entry) : [person, ...records];
     if (!persistLocal(next)) return;
   }
   setForm(null);
   setSuccess({ message: form.id ? 'Wishlist changes saved.' : 'Wishlist saved.' });
 };
 const deleteRecord = () => {
   if (persistLocal(records.filter(person => person.id !== deleting.id))) setDeleting(null);
 };
 const importRecords = async () => {
   setSuccess(null);
   if (await updateSheet({ action: 'import', records: localRecords })) {
     setImported(true);
     setSuccess({ message: 'Local wishlists imported.' });
   }
 };
 const [view, setView] = useState('Overview');
 const wishCount = useMemo(() => records.reduce((total, person) => total + person.items.length, 0), [records]);
 const peopleByType = useMemo(() => {
   const counts = { Adult: 0, Kids: 0 };
   for (const person of records) {
     const type = normalizeType(person.type);
     if (type) counts[type]++;
   }
   return counts;
 }, [records]);
 const selectView = nextView => {
   setSearch('');
   setView(nextView);
 };

 const q=search.trim().toLowerCase();
 const filtered = useMemo(() => records.filter(person =>
   (!typeFilter || normalizeType(person.type) === typeFilter) &&
   (!q || person.name.toLowerCase().includes(q) ||
     (view !== 'People' && person.items.some(item => item.toLowerCase().includes(q))))
 ), [records, q, typeFilter, view]);

 return <div className="wishlist-app">
  <header className="site-header">
    <div className="layout header-layout">
      <button type="button" className="brand" onClick={() => selectView('Overview')}>
        <span className="brand-icon"><Gift size={22} /></span>
        <span><strong>Casa A <span> Christmas Party</span></strong><small>Make every wish count.</small></span>
      </button>
      <nav aria-label="Main navigation" className="navigation">
        {[[House, 'Overview'], [Users, 'People']].map(([Icon, label]) => (
          <button key={label} type="button" aria-current={view === label ? 'page' : undefined} onClick={() => selectView(label)}>
            <Icon size={19} />{label}
          </button>
        ))}
      </nav>
    </div>
  </header>
  <section className="hero">
    <div className="layout hero-layout">
      <div className="hero-copy">
        <p className="eyebrow">{view}</p>
        <h1>{view === 'Overview' ? <>Casa A <span>Wishlist</span></> : <>Wishlist <span>People</span></>}</h1>
        <p>{view === 'Overview' ? 'Manage and explore everyone’s wishes in one place.' : 'Browse the people who have wishlists.'}</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <span className="art-gift"><Gift size={90} strokeWidth={1.7} /></span>
        <span className="art-clipboard"><i />{[0, 1, 2].map(line => <span key={line}><SquareCheckBig size={20} /><b /></span>)}</span>
        <span className="art-bag"><Heart size={44} fill="currentColor" /></span>
        <span className="art-sparks"><i /><i /><i /></span>
      </div>
    </div>
  </section>
  <main className={`layout dashboard${sheetUrl ? ' dashboard-shared' : ''}`}>
    <div className="dashboard-actions">
      <button className={primary} disabled={loading || busy} onClick={() => setShowGiftNotice(true)}><Plus size={18} /> Add Wishlist</button>
      {sheetUrl && localRecords.length > 0 && <button type="button" className={secondary + ' import-button'} disabled={loading || busy || imported} onClick={importRecords}>{busy && !form ? <><LoaderCircle size={18} className="loading-spinner" aria-hidden="true" /> Importing wishlists…</> : imported ? 'Local wishlists imported' : 'Import local wishlists'}</button>}
    </div>
    <div role="status" aria-atomic="true">
      {success && <p className="save-success"><Check size={18} aria-hidden="true" />{success.message}</p>}
    </div>
    {storageError && <p role="alert" className="mb-4 text-red-600 text-sm">{storageError}</p>}
    {syncError && <p role="alert" className="mb-4 text-red-600 text-sm">{syncError}</p>}
    {view === 'Overview' && <div className="stats-grid">
      {[[Users, Users, 'Total People', records.length, 'people'], [Heart, Gift, 'Total Wishes', wishCount, 'wishes']].map(([Icon, Watermark, label, value, tone]) => (
        <div key={label} className={`stat-card stat-${tone}`}>
          <span className="stat-icon"><Icon size={28} /></span>
          <div>
            <p>{label}</p>
            <strong>{value}</strong>
            {tone === 'people' && <p className="stat-breakdown">
              <span>Adults: {peopleByType.Adult}</span>
              <span>Kids: {peopleByType.Kids}</span>
            </p>}
          </div>
          <Watermark className="stat-watermark" size={64} aria-hidden="true" />
        </div>
      ))}
    </div>}
    <div className="list-filters">
      <div className="search-box">
        <Search size={19} />
        <input aria-label="Search wishlists" type="search" placeholder={view === 'People' ? 'Search by name...' : 'Search by name or wishlist...'} value={search} onChange={e => setSearch(e.target.value)} />
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={17} /></button>}
      </div>
      <select aria-label="Filter by type" className="type-filter" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
        <option value="">All types</option>
        {wishlistTypes.map(type => <option key={type}>{type}</option>)}
      </select>
    </div>
    <div className="records-heading">
      <h2>{view === 'People' ? 'People' : 'Wishlist Records'}</h2>
      {!loading && <span><Layers size={13} /> {filtered.length} {filtered.length === 1 ? 'record' : 'records'}</span>}
    </div>
    {loading ? <div className="list-loading" role="status"><LoaderCircle size={24} className="loading-spinner" aria-hidden="true" /> Loading wishlists…</div> : filtered.length ? <div className="records-grid">{filtered.map(person => (
      <article key={person.id} className="record-card">
        <div className="record-header">
          <span className="avatar">{person.name[0].toUpperCase()}</span>
          <div className="record-name"><h3>{person.name}</h3><p>{person.items.length} {person.items.length === 1 ? 'wish' : 'wishes'}</p></div>
          {!sheetUrl && <button type="button" aria-label={'Edit ' + person.name} className="record-edit" onClick={() => open(person)}><Pencil size={17} /></button>}
          {!sheetUrl && <button type="button" aria-label={'Delete ' + person.name} className="record-delete" onClick={() => {setError('');setDeleting(person)}}><Trash2 size={17} /></button>}
        </div>
        {view !== 'People' && <div className="record-items">
          <p>Wishlist</p>
          <ul>{person.items.map((item, index) => <li key={index}><span><Gift size={17} /></span>{item}</li>)}</ul>
        </div>}
      </article>
    ))}</div> : !storageError && !syncError && <div className="empty-state">
      <PackageOpen size={36} aria-hidden="true" />
      <h3>{q || typeFilter ? 'No results found' : 'No wishlists yet'}</h3>
      <p>{typeFilter ? 'Try changing the type filter.' : q ? (view === 'People' ? 'Try another name.' : 'Try another name or item.') : 'Create your first wishlist to get started.'}</p>
    </div>}
 </main>
 {showGiftNotice && (
   <div className={centeredOverlay} onClick={() => setShowGiftNotice(false)}>
     <section
       role="dialog"
       aria-modal="true"
       aria-labelledby="gift-notice-title"
       aria-describedby="gift-notice-description"
       className={dialog + ' max-w-sm rounded-2xl p-5 text-center sm:p-6'}
       onClick={event => event.stopPropagation()}
     >
       <h2 id="gift-notice-title" className="text-lg font-bold">Gift Value</h2>
       <div id="gift-notice-description" className="mt-2 space-y-3 text-sm text-slate-600">
         <p>
           Please be reminded that all gifts must have a minimum value of <strong>₱300.00</strong> for adults and for kids <strong>₱200.00</strong> (food/toys).
           Kindly consider this amount when creating your wishlist and purchasing gifts.
         </p>
         <p>Happy gifting, and let's make every wish count!</p>
       </div>
       <button
         type="button"
         autoFocus
         className={primary + ' mt-5 w-full'}
         onClick={() => {
           open();
           setShowGiftNotice(false);
         }}
       >
         Continue
       </button>
     </section>
   </div>
 )}
 {form&&<div className={centeredOverlay} onClick={()=>{if(!busy)setForm(null)}}><section role="dialog" aria-modal="true" aria-labelledby="form-title" className={dialog+' max-w-lg rounded-2xl'} onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between gap-2 border-b border-slate-100 p-4 sm:p-6"><div><h2 id="form-title" className="font-bold text-lg">{form.id?'Edit Wishlist':'Add Wishlist'}</h2><p className="text-xs text-slate-500 mt-1">Enter the name and wishlist items.</p></div><button type="button" className={iconButton} aria-label="Close" onClick={()=>{if(!busy)setForm(null)}}><X/></button></div><form onSubmit={save} className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6"><fieldset disabled={busy} className="min-w-0"><label htmlFor="name" className="block text-sm font-semibold mb-2">* Full Name</label><input id="name" autoComplete="name" autoFocus={window.matchMedia('(pointer: fine)').matches} required className={field} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Enter full name"/><fieldset className="mt-4">
  <legend className="text-sm font-semibold">* Type</legend>
  <div className="flex flex-wrap gap-x-5">
    {wishlistTypes.map(type => (
      <label key={type} className="inline-flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-blue-600"
          checked={normalizeType(form.type) === type}
          onChange={e => setForm({...form, type: e.target.checked ? type : ''})}
        />
        {type}
      </label>
    ))}
  </div>
</fieldset>
<p className="text-sm font-semibold mt-6 mb-3">* Wishlist Items</p><div className="space-y-3">{form.items.map((item,i)=><div key={i} className="flex items-center gap-2"><span className="text-xs text-slate-400">{i+1}.</span><input aria-label={'Wishlist item '+(i+1)} className={field} placeholder={'Enter wishlist item '+(i+1)} value={item} onChange={e=>setForm({...form,items:form.items.map((x,j)=>i===j?e.target.value:x)})}/><button type="button" aria-label={'Remove item '+(i+1)} disabled={form.items.length===1} className={iconButton+' text-red-500 disabled:opacity-30'} onClick={()=>setForm({...form,items:form.items.filter((_,j)=>j!==i)})}><Trash2 size={18}/></button></div>)}</div><button type="button" className="w-full min-h-11 mt-4 flex items-center justify-center gap-2 border border-dashed border-blue-300 text-blue-600 rounded-xl py-3 text-sm font-semibold hover:bg-blue-50" onClick={()=>setForm({...form,items:[...form.items,'']})}><Plus size={18}/> Add Another Item</button></fieldset>{error&&<p role="alert" className="text-red-600 text-sm mt-3">{error}</p>}<div className="grid gap-2 border-t border-slate-100 mt-5 pt-4 sm:flex sm:justify-end sm:gap-3 sm:mt-7 sm:pt-5"><button type="button" className={secondary} onClick={()=>{if(!busy)setForm(null)}}>Cancel</button><button className={primary} type="submit" disabled={busy}>{busy ? <LoaderCircle size={18} className="loading-spinner" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{busy ? 'Saving…' : form.id?'Save Changes':'Save Wishlist'}</button></div></form></section></div>}
 {deleting&&<div className={overlay+' items-end sm:items-center sm:p-4'} onClick={()=>{if(!busy)setDeleting(null)}}><section role="alertdialog" aria-modal="true" aria-labelledby="delete-title" className={dialog+' max-w-sm rounded-t-2xl sm:rounded-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center sm:p-6'} onClick={e=>e.stopPropagation()}><Trash2 size={30} className="mx-auto text-red-600 mb-4"/><h2 id="delete-title" className="font-bold text-lg">Delete Wishlist?</h2><p className="text-sm text-slate-500 mt-2 break-words">Remove {deleting.name} and all associated wishes?</p>{error&&<p role="alert" className="text-red-600 text-sm mt-3">{error}</p>}<div className="grid grid-cols-2 gap-3 mt-6"><button className={secondary} onClick={()=>{if(!busy)setDeleting(null)}}>Cancel</button><button className="min-h-11 bg-red-600 hover:bg-red-700 text-white rounded-xl py-3 text-sm font-semibold" disabled={busy} onClick={deleteRecord}>Delete</button></div></section></div>}
 </div>;
}
