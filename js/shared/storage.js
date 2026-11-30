window.DPStore = {
  get(k, d){ try{ let v = localStorage.getItem(k); return v==null?d:JSON.parse(v);}catch(e){return d;} },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
};
window.dpGet = (k,d)=>window.DPStore.get(k,d);
window.dpSet = (k,v)=>window.DPStore.set(k,v);
