import {Camera, Eye, Globe2, LockKeyhole, Pencil, ShieldCheck} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import * as api from '../api/professional';
import PublicProfile, {ProfessionalAvatar} from '../components/professional/PublicProfile';
import {LocationFields, ModalityField} from '../components/professional/ProfileFields';
import {control, modalityLabels, primary, secondary} from '../components/professional/fields';
import {LegacyCredentials} from './ProfessionalProfileScreen';
import ProfessionalAccreditation from './ProfessionalAccreditation';

const panel = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const heading = 'text-lg font-bold text-slate-950';

async function loadProfile() {
  // A concurrent owner edit or decision can land between the independent reads.
  // Read once more so the preview never describes a different version than the controls.
  const signal=AbortSignal.timeout(12_000);
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = await api.getProfile(signal);
    if (!data.profile) return {data};
    const publication = await api.getPublication(signal);
    if (publication.rowVersion === data.profile.rowVersion) {
      const credentials = data.manualAccreditation ? null : await api.getCredentials(signal);
      return {data,publication,credentials};
    }
  }
  throw new Error('El perfil cambió mientras lo consultabas. Actualiza para continuar.');
}

function ProfessionalDetails({data,publication,rowVersion,busy,editConflict,onSave,onCancel}) {
  const {profile} = data;
  const [initial] = useState(()=>({description:profile.description,modality:profile.modality,approaches:data.approaches}));
  const [state,setState] = useState(Object.hasOwn(publication.locations,profile.state) ? profile.state : '');
  const [city,setCity] = useState(publication.locations[state]?.includes(profile.city) ? profile.city : '');
  const [locationEdited,setLocationEdited] = useState(false);
  return <form className="space-y-4" onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    onSave({
      rowVersion, description:form.get('description'), modality:form.get('modality') || null,
      ...(locationEdited ? {state,city} : {}), ...(data.manualAccreditation ? {approachCodes:form.getAll('approachCodes')} : {}),
    });
  }}>
    <div>
      <label htmlFor="professional-description" className="text-sm font-medium text-slate-800">Descripción privada</label>
      <textarea id="professional-description" name="description" className={control} rows={4} maxLength={2000} defaultValue={initial.description}/>
    </div>
    <p className="text-sm text-slate-700">La presentación del directorio se genera con tu modalidad y ubicación.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <ModalityField defaultValue={initial.modality || ''} required={profile.isPublic}/>
      <LocationFields locations={publication.locations} state={state} city={city}
        setState={value=>{setLocationEdited(true);setState(value);}} setCity={value=>{setLocationEdited(true);setCity(value);}}
        required={profile.isPublic}/>
    </div>
    {locationEdited && state && !city && <p className="text-sm text-slate-700">Elige una ciudad para guardar la ubicación.</p>}
    {data.manualAccreditation && data.catalog.length > 0 && <fieldset className="space-y-2 rounded-xl border border-slate-200 px-3 pb-3">
      <legend className="px-1 text-sm font-semibold text-slate-800">Enfoques declarados (opcional)</legend>
      <p className="text-sm text-slate-700">Estas opciones del ensayo reflejan tu práctica declarada.</p>
      <div className="flex flex-wrap gap-x-5">
        {data.catalog.map(({code,label})=><label key={code} className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="approachCodes" className="h-4 w-4 accent-indigo-700" value={code}
            defaultChecked={initial.approaches.includes(code)}/>{label}
        </label>)}
      </div>
    </fieldset>}
    <div className="flex flex-wrap gap-2">
      <button className={primary} disabled={busy || editConflict || Boolean(locationEdited && state && !city)}>Guardar información</button>
      <button type="button" className={secondary} disabled={busy} onClick={onCancel}>Cancelar</button>
    </div>
  </form>;
}

function PresentationSummary({data}) {
  const {profile}=data;
  return <>
    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{profile.description || 'Agrega una descripción para tu perfil privado.'}</p>
    <dl className="grid gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
      <div><dt className="font-semibold text-slate-900">Modalidad</dt><dd className="text-slate-700">{modalityLabels[profile.modality] || 'Por elegir'}</dd></div>
      <div><dt className="font-semibold text-slate-900">Ubicación</dt>
        <dd className="break-words text-slate-700">{[profile.city,profile.state].filter((value,i,all)=>value && all.indexOf(value)===i).join(', ') || 'Por elegir'}</dd></div>
      <div className="sm:col-span-2"><dt className="font-semibold text-slate-900">Enfoques declarados</dt>
        <dd className="text-slate-700">{data.catalog.filter(item=>data.approaches.includes(item.code)).map(item=>item.label).join(' · ') || 'Sin enfoques seleccionados'}</dd></div>
    </dl>
  </>;
}

function PhotoSettings({data,isPublic,busy,run}) {
  const [selection,setSelection] = useState(null);
  const [photoError,setPhotoError] = useState('');
  const {profile} = data;
  useEffect(()=>()=>{if(selection) URL.revokeObjectURL(selection.url);},[selection]);
  return <details className="rounded-xl border border-slate-200 px-4">
    <summary className="cursor-pointer py-3 text-sm font-semibold text-slate-800">Gestionar fotografía</summary>
    <div className="space-y-3 pb-4">
      {data.capabilities.photographsConfigured ? <>
        <p className="text-sm text-slate-700">JPEG, PNG o WebP estático, hasta 5 MiB.
          {isPublic && ' Al guardar la foto, los visitantes la verán en tu perfil del directorio.'}</p>
        <label className="block text-sm font-medium text-slate-800">Seleccionar fotografía
          <input type="file" className={control} accept="image/jpeg,image/png,image/webp" disabled={busy}
            aria-invalid={Boolean(photoError)} aria-describedby={photoError?'professional-photo-error':undefined} onChange={event=>{
            const input=event.currentTarget;
            const file=input.files[0];
            if(file?.size>api.PHOTO_MAX_BYTES){
              input.value='';
              setSelection(null);
              setPhotoError(api.PHOTO_SIZE_ERROR);
              return;
            }
            setPhotoError('');
            setSelection(file ? {file,url:URL.createObjectURL(file)} : null);
          }}/>
        </label>
        {photoError && <p id="professional-photo-error" role="alert" className="text-sm font-medium text-rose-900">{photoError}</p>}
        {selection && <img src={selection.url} alt="Vista previa de la fotografía seleccionada"
          className="h-24 w-24 rounded-xl border border-slate-200 object-cover"/>}
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={busy || !selection} onClick={()=>{
            setPhotoError('');
            run(()=>api.uploadPhoto(selection.file,profile.rowVersion,{publish:isPublic}),
              isPublic ? 'Fotografía pública actualizada.' : 'Fotografía guardada en privado.',
              {onError:setPhotoError,photoFrom:profile.rowVersion});
          }}>{isPublic ? 'Guardar foto pública' : 'Guardar fotografía'}</button>
          {profile.currentPhotoId && <button className={secondary} disabled={busy} onClick={()=>
            run(()=>api.retirePhoto(profile.rowVersion),'Fotografía retirada del perfil.',{photoFrom:profile.rowVersion})}>Retirar fotografía</button>}
          <button className={secondary} disabled={busy} onClick={()=>
            run(()=>api.recoverUploads(profile.rowVersion),'Cargas incompletas retiradas.',{photoFrom:profile.rowVersion})}>Descartar cargas incompletas</button>
        </div>
      </> : <p className="text-sm text-slate-700">El almacenamiento de fotografías está deshabilitado en este entorno.</p>}
    </div>
  </details>;
}

function PublicationConfirmation({publish,busy,onCancel,onConfirm}) {
  const dialog=useRef(null);
  useEffect(()=>{
    const element=dialog.current;
    element.showModal();
    return ()=>element.close();
  },[]);
  return <dialog ref={dialog} aria-labelledby="publication-confirmation-title"
    className="w-[calc(100%-2rem)] max-w-md space-y-4 rounded-2xl border border-slate-200 p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50 sm:p-6"
    onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}>
    <h2 className={heading} id="publication-confirmation-title">{publish ? 'Publicar tu perfil' : 'Retirar tu perfil público'}</h2>
    <p className="text-sm leading-6 text-slate-700">{publish
      ? 'Cualquier visitante del ensayo podrá ver los datos de la vista previa. Las copias que otras personas descarguen pueden conservarse después del retiro.'
      : 'Los visitantes dejarán de ver tu perfil y fotografía. Tu preferencia de recepción se conservará.'}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondary} disabled={busy} onClick={onCancel}>Cancelar</button>
      <button type="button" className={publish ? primary : secondary + ' border-rose-300 text-rose-900'} disabled={busy} onClick={onConfirm}>
        {publish ? 'Confirmar publicación' : 'Confirmar retiro'}
      </button>
    </div>
  </dialog>;
}

export default function ProfessionalDirectorySettings({name}) {
  const [record,setRecord] = useState(null);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [load,setLoad] = useState(0);
  const [editVersion,setEditVersion] = useState(null);
  const [preview,setPreview] = useState(false);
  const [confirm,setConfirm] = useState(null);
  const [photo,setPhoto] = useState(null);
  const previewHeading = useRef(null);
  const saving = useRef(false);
  useEffect(()=>{
    let live=true;
    loadProfile().then(next=>{if(live)setRecord(next);}).catch(e=>{if(live)setError(e.message);});
    return ()=>{live=false;};
  },[load]);

  const photoId=record?.data.profile?.currentPhotoId;
  useEffect(()=>{
    if (!photoId) return;
    let live=true, url;
    api.loadPhoto(photoId).then(blob=>{
      url=URL.createObjectURL(blob);
      if (live) setPhoto({id:photoId,url});
      else URL.revokeObjectURL(url);
    }).catch(()=>{if(live)setPhoto({id:photoId,url:''});});
    return ()=>{live=false;if(url)URL.revokeObjectURL(url);};
  },[photoId,load]);
  const photoSource=photo?.id===photoId ? photo?.url || '' : '';
  const refresh=()=>{setError('');setLoad(value=>value+1);};
  const run=async(operation,message,{onError=setError,photoFrom,closeEdit=false}={})=>{
    if(saving.current) return;
    saving.current=true;
    setBusy(true);setError('');setNotice('');
    try {
      const result=await operation();
      if(closeEdit) setEditVersion(null);
      if(photoFrom!==undefined){
        // Only advance the draft using the result of a photo mutation made against
        // its exact version. The following read can include a different writer.
        setEditVersion(version=>version===photoFrom ? result.rowVersion : version);
      }
      setConfirm(null);setNotice(message);
      try {setRecord(await loadProfile());} catch {
        setError('El cambio se guardó. Actualiza el perfil para ver los datos recientes.');
      }
    } catch (e) {
      setConfirm(null);onError(e.message);
    } finally {
      saving.current=false;
      setBusy(false);
    }
  };
  const {data,publication,credentials}=record || {};
  const profile=data?.profile;
  const editConflict=editVersion!==null && editVersion!==profile?.rowVersion;
  const eligible=Boolean(publication?.profile);
  const isPublic=Boolean(profile?.isPublic && publication?.ready);
  const displayName=publication?.approvedName || name || 'Mi perfil profesional';
  const accreditation=eligible ? 'Acreditación vigente' : publication?.approvedName && data.manualAccreditation
    ? 'Acreditación por revalidar' : profile?.pendingCredentialVersion && data.manualAccreditation
      ? 'Acreditación en revisión' : 'Acreditación requerida';

  return <div className="app-layout-reading space-y-5" aria-label="Perfil profesional privado">
    <header className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-100 via-indigo-50 to-white p-5 sm:p-8">
      <h1 className="text-sm font-semibold text-indigo-900">Mi perfil profesional</h1>
      <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
        <ProfessionalAvatar name={displayName} src={photoSource} large/>
        <div className="min-w-0 space-y-2">
          <p className="break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{displayName}</p>
          {profile && <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-indigo-950">
              <ShieldCheck size={14} aria-hidden="true"/>{accreditation}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-800">
              {isPublic ? <Globe2 size={14} aria-hidden="true"/> : <LockKeyhole size={14} aria-hidden="true"/>}
              {isPublic ? 'Perfil público' : 'Perfil privado'}
            </span>
            {eligible && profile.pendingCredentialVersion && <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-800">
              Cambios en revisión
            </span>}
          </div>}
        </div>
      </div>
    </header>
    {error && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
      <p role="alert" className="text-sm text-rose-900">{error}</p>
      <button className={secondary} disabled={busy} onClick={refresh}>Actualizar perfil</button>
    </div>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-950">{notice}</p>}
    {!record ? !error && <p role="status" className="text-sm text-slate-700">Cargando tu perfil…</p> : !profile ?
      <div className={panel}><p>Prepara tu perfil privado antes de configurar la publicación.</p>
        <button className={primary} disabled={busy} onClick={()=>run(api.createProfile,'Perfil privado creado.')}>Crear perfil privado</button>
      </div> : <>
      <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
        <section className={panel} aria-labelledby="professional-presentation">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={heading} id="professional-presentation">Presentación profesional</h2>
            {editVersion===null && <button className={secondary} disabled={busy} onClick={()=>setEditVersion(profile.rowVersion)}><Pencil size={16} aria-hidden="true"/> Editar información</button>}
          </div>
          {editVersion!==null ? <>
            {!busy && editConflict && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p role="status" className="text-sm text-amber-950">El perfil cambió desde que empezaste a editar. Tu borrador sigue abierto.</p>
              <details className="space-y-2">
                <summary className="cursor-pointer text-sm font-semibold text-slate-900">Revisar información guardada</summary>
                <PresentationSummary data={data}/>
                <button type="button" className={secondary} disabled={busy} onClick={()=>{
                  setEditVersion(profile.rowVersion);setError('');
                }}>Usar esta versión para mi borrador</button>
              </details>
            </div>}
            <ProfessionalDetails data={data} publication={publication} rowVersion={editVersion}
              busy={busy} editConflict={editConflict}
              onCancel={()=>setEditVersion(null)} onSave={changes=>run(()=>api.updateProfile(changes),'Información guardada.',{closeEdit:true})}/>
          </> : <PresentationSummary data={data}/>}
          <PhotoSettings key={profile.currentPhotoId || 'no-photo'} data={data} isPublic={isPublic} busy={busy} run={run}/>
          {photoId && photo?.id===photoId && !photoSource && <p className="flex gap-2 text-sm text-slate-700"><Camera size={17} aria-hidden="true"/>
            No pudimos cargar tu fotografía. Actualiza el perfil antes de publicarla.</p>}
        </section>
        <section className={panel} aria-labelledby="profile-visibility">
          <h2 className={heading} id="profile-visibility">Visibilidad y recepción</h2>
          <div className="space-y-3 border-b border-slate-200 pb-4">
            <p className="text-sm leading-6 text-slate-700">{isPublic
              ? 'Tu perfil aparece en el directorio del ensayo.'
              : !eligible ? 'Para publicar necesitas una acreditación manual vigente.'
                : !publication.ready ? 'Elige la modalidad y ubicación antes de publicar.' : 'Revisa qué datos verán los visitantes antes de publicar.'}</p>
            <div className="flex flex-wrap gap-2">
              {eligible && <button className={isPublic ? secondary : primary} disabled={busy} aria-expanded={preview}
                aria-controls={preview ? 'publication-preview' : undefined} onClick={()=>{
                  if (!preview) requestAnimationFrame(()=>previewHeading.current?.focus());
                  setPreview(!preview);
                }}><Eye size={17} aria-hidden="true"/>{preview ? 'Ocultar vista previa' : 'Ver vista previa'}</button>}
              {profile.isPublic && <button className={secondary} disabled={busy} onClick={()=>setConfirm({publish:false,version:profile.rowVersion})}>Retirar del directorio</button>}
              {isPublic && <a className={secondary} href={'/directorio/'+profile.publicId}>Ver perfil publicado</a>}
            </div>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Recepción de nuevos pacientes</h3>
            <p className="text-sm text-slate-700">La recepción solo cambia el indicador visible en tu perfil publicado.</p>
            <button type="button" aria-pressed={profile.acceptsNewPatients && eligible} className={secondary}
              disabled={busy || (!eligible && !profile.acceptsNewPatients)} onClick={()=>run(
                ()=>api.updatePublication({rowVersion:profile.rowVersion,acceptsNewPatients:!profile.acceptsNewPatients}),
                profile.acceptsNewPatients ? 'Recepción desactivada.' : 'Recepción activada.'
              )}>{profile.acceptsNewPatients ? 'Desactivar recepción' : 'Activar recepción'}</button>
          </div>
        </section>
      </div>
      {preview && publication.profile && <section id="publication-preview" aria-labelledby="preview-heading" className={panel}>
        <h2 id="preview-heading" ref={previewHeading} tabIndex={-1} className={heading}>Vista previa del perfil público</h2>
        <PublicProfile profile={publication.profile} preview previewPhoto={photoSource}/>
        {!isPublic && <button className={primary} disabled={busy || !publication.ready || Boolean(publication.profile.photoUrl && !photoSource)}
          onClick={()=>setConfirm({publish:true,version:publication.rowVersion})}>Publicar perfil</button>}
      </section>}
      <details className={panel}>
        <summary className="cursor-pointer font-bold text-slate-950">Formación y acreditación</summary>
        <div className="space-y-4 pt-2">
          {data.manualAccreditation ? <ProfessionalAccreditation onChange={refresh}/> :
            <LegacyCredentials credentials={credentials} rowVersion={profile.rowVersion} busy={busy} run={run}/>}
        </div>
      </details>
      {confirm && <PublicationConfirmation publish={confirm.publish} busy={busy} onCancel={()=>setConfirm(null)}
        onConfirm={()=>run(()=>api.updatePublication({rowVersion:confirm.version,isPublic:confirm.publish}),
          confirm.publish ? 'Perfil publicado en el directorio.' : 'Perfil retirado del directorio.')}/>}
    </>}
  </div>;
}
