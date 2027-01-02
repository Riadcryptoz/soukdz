/* Force LIGHT on every load (market needs light): migrate any old saved
   soukdz_theme=dark to light once, ignore saved dark thereafter.
   Dark is available only by explicit toggle during the current session. */
try{
  if(localStorage.getItem("soukdz_theme")==="dark")localStorage.setItem("soukdz_theme","light");
  if(!localStorage.getItem("soukdz_theme_light_migrated_v1"))localStorage.setItem("soukdz_theme_light_migrated_v1","1");
}catch(e){}
document.documentElement.dataset.theme="light";
