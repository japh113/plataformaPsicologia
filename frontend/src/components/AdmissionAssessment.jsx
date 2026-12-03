import { useEffect,useRef,useState } from 'react';
import { apiRequest } from '../api/client';
const risks={unevaluated:'NO EVALUADO',none:'Sin riesgo identificado',low:'Bajo',medium:'Medio',high:'Alto'};
const button='rounded-lg bg-indigo-700 px-4 py-2 text-white disabled:opacity-50';
const confirmationKey=(id,reviewState,record,referenceField)=>JSON.stringify([
  id,record.episodeId,reviewState,record.version,record[referenceField],record.expectedRevision,
]);
export default function AdmissionAssessment({id,version,submission:submitted,documentRevision,mode,reviewState,professionalName,onUnavailable,onDetail}) {
  const directed=mode==='directed',submission=directed?documentRevision:submitted;
  const referenceField=directed?'documentRevision':'submission',latestField=directed?'latestDocument':'latestSubmission',prefix=directed?'/directed':'';
  const [snapshot,setSnapshot]=useState(null),[context,setContext]=useState(''),[risk,setRisk]=useState('unevaluated');
  const [confirmation,setConfirmation]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[conflict,setConflict]=useState(false);
  const alive=useRef(false),generation=useRef(0),busyOwner=useRef(null),operation=useRef(null),initialized=useRef(false);
  const record=snapshot?.id===id?snapshot.record:null;
  const concordant=record&&snapshot.verified&&snapshot.version===version&&snapshot.submission===submission&&snapshot.reviewState===reviewState&&record.version===version&&record[referenceField]===submission;
  const canAssess=Boolean(concordant&&(directed?['documented','validated']:['submitted','validated']).includes(reviewState)&&record.canAssess);
  const reference=canAssess?confirmationKey(id,reviewState,record,referenceField):null;
  const confirmed=reference!==null&&confirmation===reference;
  const current=(canAssess||directed&&concordant)?record.current:null;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  // View generations reject stale results; each busy operation has its own owner.
  useEffect(()=>{
    const sequence=generation;let active=true;const request=++sequence.current;
    const load=async()=>{try{const response=await apiRequest('/admissions/'+id+prefix+'/record');if(!active||request!==generation.current)return;
      if(response.data.version!==version||response.data[referenceField]!==submission){
        setConfirmation(null);
        setSnapshot(previous=>previous?{...previous,verified:false}:null);setConflict(true);setError('La referencia cambió. Actualiza las referencias y revisa sus respuestas; tu texto se conserva.');return;
      }
      const received=response.data.canAssess?confirmationKey(id,reviewState,response.data,referenceField):null;
      setConfirmation(previous=>previous===received?previous:null);
      setSnapshot({id,version,submission,reviewState,verified:true,record:response.data});setError('');
      if(!initialized.current){initialized.current=true;setContext(response.data.current?.context||'');setRisk(response.data.current?.riskLevel||'unevaluated');}
    }catch(e){if(active&&request===generation.current){setSnapshot(previous=>previous?{...previous,verified:false}:null);setConfirmation(null);setError(e.message);if([401,403,404].includes(e.status)){setSnapshot(null);setContext('');onUnavailable();}}}};
    void load();return()=>{active=false;++sequence.current;};
  },[id,version,submission,reviewState,onUnavailable,referenceField,prefix]);
  const refresh=async()=>{
    const request=++generation.current,owner={};busyOwner.current=owner;setBusy(true);setConfirmation(null);setSnapshot(previous=>previous?{...previous,verified:false}:null);
    try{const detail=await apiRequest('/admissions/'+id);const response=await apiRequest('/admissions/'+id+prefix+'/record');if(!alive.current||request!==generation.current)return;
      if(detail.data.version!==response.data.version||detail.data[latestField]!==response.data[referenceField]){setConflict(true);throw Object.assign(new Error('La referencia volvió a cambiar. Actualiza nuevamente; tu texto se conserva.'),{status:409});}
      setSnapshot({id,version:detail.data.version,submission:detail.data[latestField],reviewState:detail.data.reviewState,verified:true,record:response.data});
      // Initialize the first recovered snapshot once; later retries keep local edits.
      if(!initialized.current){initialized.current=true;setContext(response.data.current?.context||'');setRisk(response.data.current?.riskLevel||'unevaluated');}
      setConflict(false);operation.current=null;setError('');onDetail?.(detail.data);
    }catch(e){if(alive.current&&request===generation.current){setError(e.message);if([401,403,404].includes(e.status)){setSnapshot(null);setContext('');onUnavailable();}}}
    finally{if(alive.current&&busyOwner.current===owner){busyOwner.current=null;setBusy(false);}}
  };
  const save=async()=>{
    if(busy||busyOwner.current||conflict||!confirmed||!canAssess)return;
    const payload={expectedVersion:record.version,expectedRevision:record.expectedRevision,episodeId:record.episodeId,[referenceField]:record[referenceField],riskLevel:risk,context,confirmed:true};
    const key=JSON.stringify(payload);if(operation.current?.key!==key)operation.current={key,id:crypto.randomUUID()};
    const request=++generation.current,owner={};busyOwner.current=owner;setBusy(true);setError('');
    try{
      await apiRequest('/admissions/'+id+prefix+'/assess',{method:'POST',body:JSON.stringify({...payload,operationId:operation.current.id})});
      if(!alive.current||request!==generation.current)return;
      operation.current=null;setConfirmation(null);await refresh();
    }catch(e){if(!alive.current||request!==generation.current)return;setError(e.message);
      if(e.status===409){setConflict(true);setConfirmation(null);operation.current=null;}
      if([401,403,404].includes(e.status)){setSnapshot(null);setConfirmation(null);setContext('');onUnavailable();}
    }finally{
      // An invalidated save still releases its busy state, never that of a newer operation.
      if(alive.current&&busyOwner.current===owner){busyOwner.current=null;setBusy(false);}
    }
  };
  return <section aria-label="Valoración profesional privada" className="space-y-3 rounded-lg border border-indigo-200 p-4">
    <h3 className="font-bold">Valoración profesional privada</h3>
    <p>Solo para esta admisión. Registrar una valoración y validar la entrevista son actos independientes; ninguno activa tratamiento.</p>
    {error&&<p role="alert">{error}</p>}
    {record&&<><p>{directed?'Versión documental actual: ':'Envío actual: '}{submission||'ninguno'}. Riesgo: <strong>{risks[current?.riskLevel]||'NO EVALUADO'}</strong></p>
      {current&&<p className="whitespace-pre-wrap">Contexto vigente: {current.context}</p>}
      {!concordant&&<p role="status">La ficha debe actualizarse para este envío. Las valoraciones anteriores se conservan en el historial.</p>}
      {!canAssess&&<p>{directed?'La corrección pendiente bloquea nuevas valoraciones; la valoración registrada se conserva para su versión.':'La valoración requiere un envío elegible. Durante una corrección se conserva únicamente el historial.'}</p>}
      <form autoComplete="off" className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
        <label className="block" htmlFor={'assessment-risk-'+id}>Riesgo profesional</label><select id={'assessment-risk-'+id} className="block w-full rounded-lg border p-2" value={risk} disabled={busy||!canAssess} onChange={e=>{setRisk(e.target.value);setConfirmation(null);}}>{Object.entries(risks).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
        <label className="block" htmlFor={'assessment-context-'+id}>Contexto profesional privado</label><textarea id={'assessment-context-'+id} className="block w-full rounded-lg border p-2" maxLength={10000} value={context} disabled={busy||!canAssess} onChange={e=>{setContext(e.target.value);setConfirmation(null);}}/>
        <label className="block"><input type="checkbox" checked={confirmed} disabled={busy||conflict||!canAssess} onChange={e=>setConfirmation(e.target.checked?reference:null)}/> Registro expresamente esta valoración para {directed?'la versión documental':'el envío'} {record[referenceField]} del episodio {record.episodeId}.</label>
        <button className={button} disabled={busy||conflict||!confirmed||!canAssess}>Registrar valoración privada</button>
      </form>
      {conflict&&<p>El estado cambió. Tu texto local se conserva. Actualiza las referencias y revisa el envío antes de confirmar otra vez.</p>}
      <details><summary>Historial de valoraciones privadas ({record.history.length})</summary>{record.history.map(v=><article key={v.revision} className="border-t py-2"><p>Revisión {v.revision} · {directed?'Documento':'Envío'} {v[referenceField]} · Autor {professionalName||v.authorId} · {new Date(v.recordedAt).toLocaleString()}</p><p>{risks[v.riskLevel]||'NO EVALUADO'}</p><p className="whitespace-pre-wrap">{v.context}</p></article>)}</details>
    </>}
      <button type="button" className={button} disabled={busy} onClick={()=>void refresh()}>Actualizar referencias y conservar texto</button>
  </section>;
}
