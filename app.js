// NEXMAP frontend MVP. Public demo endpoints are for development, not production scale.
const CONFIG = {
  vectorStyle: "https://tiles.openfreemap.org/styles/liberty",
  satelliteTiles: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  nominatim: "https://nominatim.openstreetmap.org/search",
  reverse: "https://nominatim.openstreetmap.org/reverse",
  osrm: "https://router.project-osrm.org/route/v1",
  // Add licensed provider credentials before enabling these integrations:
  tomtomTrafficKey: "",
  mapillaryClientToken: ""
};
const $ = id => document.getElementById(id);
const map = new maplibregl.Map({
  container:"map", style:CONFIG.vectorStyle, center:[77.2090,28.6139], zoom:11,
  pitch:0, bearing:0, attributionControl:false
});
map.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right");
let selected=null, selectedMarker=null, routeLayer=false, routeCoords=null, userMarker=null;
let searchTimer=null, currentLayer="streets";
const savedKey="nexmap_saved_places_v1";
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(msg){$("toast").textContent=msg;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),3000)}
function showPanel(name){
  ["explore","directions","saved"].forEach(n=>{$(n+"Panel").classList.toggle("hidden",n!==name)});
  document.querySelectorAll(".quick-action").forEach(b=>b.classList.toggle("active",b.dataset.panel===name));
  if(name==="saved")renderSaved();
}
document.querySelectorAll(".quick-action").forEach(b=>b.addEventListener("click",()=>showPanel(b.dataset.panel)));
$("sidebarToggle").onclick=()=>$("sidebar").classList.remove("open");
$("mobileMenu").onclick=()=>$("sidebar").classList.add("open");
map.on("click",async e=>{
  const {lng,lat}=e.lngLat;
  setSelected({name:"Selected map location",display_name:`${lat.toFixed(5)}, ${lng.toFixed(5)}`,lat,lon:lng});
  try{const r=await fetch(`${CONFIG.reverse}?format=jsonv2&lat=${lat}&lon=${lng}`);if(r.ok){const d=await r.json();if(d.display_name)setSelected({...d,name:d.name||d.display_name.split(",")[0],lat,lon:lng})}}catch{}
});
function setSelected(place){
  selected=place;
  const name=place.name||place.display_name||"Selected place";
  $("selectedPlace").innerHTML=`<div class="pin-bubble">⌖</div><div><strong>${esc(name)}</strong><small>${esc(place.display_name||`${Number(place.lat).toFixed(5)}, ${Number(place.lon).toFixed(5)}`)}</small></div>`;
  $("saveSelected").disabled=false;
  if(selectedMarker)selectedMarker.remove();
  selectedMarker=new maplibregl.Marker({color:"#2563eb"}).setLngLat([+place.lon,+place.lat]).addTo(map);
  map.flyTo({center:[+place.lon,+place.lat],zoom:15,speed:1.2});
}
async function geocode(q){
  const url=`${CONFIG.nominatim}?format=jsonv2&limit=6&addressdetails=1&q=${encodeURIComponent(q)}`;
  const r=await fetch(url,{headers:{"Accept-Language":"en"}});
  if(!r.ok)throw new Error("Search service unavailable");
  return r.json();
}
function renderResults(items){
  const box=$("searchResults");box.innerHTML="";
  if(!items.length){box.innerHTML='<div class="result-item">No places found</div>';box.classList.remove("hidden");return}
  items.forEach(p=>{
    const div=document.createElement("div");div.className="result-item";
    div.innerHTML=`${esc(p.name||p.display_name.split(",")[0])}<small>${esc(p.display_name)}</small>`;
    div.onclick=()=>{setSelected(p);$("searchInput").value=p.name||p.display_name;box.classList.add("hidden");$("sidebar").classList.remove("open")};
    box.appendChild(div);
  });box.classList.remove("hidden");
}
$("searchInput").addEventListener("input",()=>{
  clearTimeout(searchTimer);const q=$("searchInput").value.trim();
  if(q.length<3){$("searchResults").classList.add("hidden");return}
  searchTimer=setTimeout(async()=>{try{renderResults(await geocode(q))}catch(e){toast(e.message)}},650);
});
$("searchInput").addEventListener("keydown",e=>{if(e.key==="Enter"){const first=$("searchResults").firstElementChild;if(first)first.click()}});
$("clearSearch").onclick=()=>{$("searchInput").value="";$("searchResults").classList.add("hidden")};
document.addEventListener("click",e=>{if(!e.target.closest(".search-wrap"))$("searchResults").classList.add("hidden")});
$("saveSelected").onclick=()=>{
  if(!selected)return;const list=JSON.parse(localStorage.getItem(savedKey)||"[]");
  const item={name:selected.name||selected.display_name.split(",")[0],address:selected.display_name,lat:+selected.lat,lon:+selected.lon};
  if(!list.some(x=>Math.abs(x.lat-item.lat)<1e-5&&Math.abs(x.lon-item.lon)<1e-5)){list.unshift(item);localStorage.setItem(savedKey,JSON.stringify(list));toast("Place saved")}
  else toast("This place is already saved");
  renderSaved();
};
function renderSaved(){
  const list=JSON.parse(localStorage.getItem(savedKey)||"[]");
  $("savedList").innerHTML=list.length?list.map((p,i)=>`<div class="saved-item"><span>☆</span><button class="saved-main" data-go="${i}">${esc(p.name)}<small>${esc(p.address||"Saved location")}</small></button><button data-delete="${i}" title="Remove">×</button></div>`).join(""):'<div class="empty-state">No saved places yet. Save a location from the map.</div>';
  $("savedList").querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{const p=list[+b.dataset.go];setSelected({name:p.name,display_name:p.address,lat:p.lat,lon:p.lon});showPanel("explore")});
  $("savedList").querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>{list.splice(+b.dataset.delete,1);localStorage.setItem(savedKey,JSON.stringify(list));renderSaved()});
}
function setRoute(coords){
  const data={type:"Feature",properties:{},geometry:{type:"LineString",coordinates:coords}};
  if(map.getSource("route"))map.getSource("route").setData(data);
  else{map.addSource("route",{type:"geojson",data});map.addLayer({id:"route-line",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#2563eb","line-width":6,"line-opacity":.9}})}
  routeCoords=coords;const bounds=coords.reduce((b,c)=>b.extend(c),new maplibregl.LngLatBounds(coords[0],coords[0]));
  map.fitBounds(bounds,{padding:75,duration:900});
}
async function resolvePoint(q){if(q==="__CURRENT__"){if(!userMarker)throw new Error("Get your location first");const c=userMarker.getLngLat();return {lat:c.lat,lon:c.lng,name:"My location"}}const a=await geocode(q);if(!a.length)throw new Error(`Could not find: ${q}`);return {lat:+a[0].lat,lon:+a[0].lon,name:a[0].name||a[0].display_name}}
$("routeBtn").onclick=async()=>{
  const from=$("fromInput").value.trim(),to=$("toInput").value.trim();
  if(!from||!to){toast("Enter both starting point and destination");return}
  $("routeBtn").disabled=true;$("routeBtn").textContent="Calculating…";
  try{
    const [a,b]=await Promise.all([resolvePoint(from),resolvePoint(to)]);
    const url=`${CONFIG.osrm}/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson&steps=true`;
    const r=await fetch(url);if(!r.ok)throw new Error("Routing service unavailable");
    const d=await r.json();if(d.code!=="Ok"||!d.routes.length)throw new Error("No driving route found");
    const rt=d.routes[0];setRoute(rt.geometry.coordinates);
    $("routeSummary").innerHTML=`<strong>${(rt.distance/1000).toFixed(1)} km</strong><br>Estimated ${(rt.duration/60).toFixed(0)} min · Driving route`;
    $("routeSummary").classList.remove("hidden");
    const steps=rt.legs.flatMap(l=>l.steps).filter(s=>s.name||s.maneuver.type!=="turn");
    $("routeSteps").innerHTML=steps.slice(0,12).map(s=>`<div class="step">➜ ${esc(s.maneuver.type.replaceAll("_"," "))}${s.name?" onto "+esc(s.name):""} · ${(s.distance/1000).toFixed(2)} km</div>`).join("");
    toast("Route calculated");
  }catch(e){toast(e.message)}finally{$("routeBtn").disabled=false;$("routeBtn").textContent="Find route"}
};
function locate(){
  if(!navigator.geolocation){toast("Geolocation is not supported");return}
  toast("Finding your location…");
  navigator.geolocation.getCurrentPosition(pos=>{
    const c=[pos.coords.longitude,pos.coords.latitude];
    if(userMarker)userMarker.remove();
    userMarker=new maplibregl.Marker({color:"#16a36a"}).setLngLat(c).setPopup(new maplibregl.Popup().setText("You are here")).addTo(map);
    map.flyTo({center:c,zoom:16});toast("Location found");
  },err=>toast(err.message||"Unable to get location"),{enableHighAccuracy:true,timeout:12000});
}
$("locateBtn").onclick=locate;$("useMyLocation").onclick=()=>{locate();$("fromInput").value="__CURRENT__"};
$("zoomIn").onclick=()=>map.zoomIn();$("zoomOut").onclick=()=>map.zoomOut();$("resetNorth").onclick=()=>map.easeTo({bearing:0,pitch:0});
$("pitchBtn").onclick=()=>{const p=map.getPitch()>20?0:55;map.easeTo({pitch:p,bearing:p? -18:0,duration:800});$("buildingsToggle").checked=p>20;toggleBuildings(p>20)};
function toggleBuildings(on){
  if(!map.getLayer("3d-buildings")){
    const style=map.getStyle();const source=style.sources.openfreemap;
    if(!source)return;
    const layers=style.layers||[];const label=layers.find(l=>l.type==="symbol"&&l.layout&&l.layout["text-field"]);
    map.addLayer({id:"3d-buildings",source:"openfreemap","source-layer":"building",type:"fill-extrusion",minzoom:14,filter:["!=",["get","hide_3d"],true],paint:{"fill-extrusion-color":"#b8c5d4","fill-extrusion-height":["interpolate",["linear"],["zoom"],14,0,16,["coalesce",["get","render_height"],8]],"fill-extrusion-base":["coalesce",["get","render_min_height"],0],"fill-extrusion-opacity":.82}},label?label.id:undefined);
  }
  map.setLayoutProperty("3d-buildings","visibility",on?"visible":"none");
  if(on&&map.getPitch()<20)map.easeTo({pitch:55,bearing:-18});
}
$("buildingsToggle").onchange=e=>toggleBuildings(e.target.checked);
function switchLayer(layer){
  currentLayer=layer;
  document.querySelectorAll(".layer-choice").forEach(b=>b.classList.toggle("selected",b.dataset.layer===layer));
  if(layer==="satellite"){
    if(!map.getSource("satellite"))map.addSource("satellite",{type:"raster",tiles:[CONFIG.satelliteTiles],tileSize:256,attribution:"Imagery © Esri"});
    if(!map.getLayer("satellite-layer"))map.addLayer({id:"satellite-layer",type:"raster",source:"satellite"});
    map.setLayoutProperty("satellite-layer","visibility","visible");
    const styleLayers=map.getStyle().layers;
    styleLayers.forEach(l=>{if(l.id!=="satellite-layer"&&l.id!=="3d-buildings"&&l.type!=="background")try{map.setLayoutProperty(l.id,"visibility","none")}catch{}});
    if(map.getLayer("3d-buildings"))map.setLayoutProperty("3d-buildings","visibility","none");
  }else{
    if(map.getLayer("satellite-layer"))map.setLayoutProperty("satellite-layer","visibility","none");
    map.getStyle().layers.forEach(l=>{if(l.id!=="satellite-layer")try{map.setLayoutProperty(l.id,"visibility","visible")}catch{}});
    if($("buildingsToggle").checked)toggleBuildings(true);
  }
}
document.querySelectorAll(".layer-choice").forEach(b=>b.onclick=()=>switchLayer(b.dataset.layer));
$("trafficToggle").onchange=e=>{
  $("trafficNotice").classList.toggle("hidden",!e.target.checked);
  if(e.target.checked){if(!CONFIG.tomtomTrafficKey)toast("Traffic needs a TomTom API key. See README.");else toast("Traffic provider adapter needs configuration.");}
};
$("streetViewBtn").onclick=()=>{
  if(!map.getCenter())return;
  const c=map.getCenter();const url=`https://www.mapillary.com/app/?lat=${c.lat}&lng=${c.lng}&z=17`;
  window.open(url,"_blank","noopener");
  $("streetNotice").classList.remove("hidden");
};
map.on("load",()=>{renderSaved();toggleBuildings(false)});
