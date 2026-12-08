import{n as e}from"./rolldown-runtime-Bh1tDfsg.js";import{B as t,U as n,l as r}from"./lazyRouteComponent-DMD7Rj6X.js";import{f as i}from"./i18n-BmHt9uoZ.js";var a=e(n(),1);function o(e){let n=r();return a.useCallback(async(...r)=>{try{let n=await e(...r);if(t(n))throw n;return n}catch(e){if(t(e))return e.options._fromLocation=n.stores.location.get(),n.navigate(n.resolveRedirect(e).options);throw e}},[n,e])}var s=`default`,c=`default.light.dark.cupcake.bumblebee.emerald.corporate.synthwave.retro.cyberpunk.valentine.halloween.garden.forest.aqua.lofi.pastel.fantasy.wireframe.black.luxury.dracula.cmyk.autumn.business.acid.lemonade.night.coffee.winter.dim.nord.sunset.caramellatte.abyss.silk`.split(`.`);function l(e){return(e??``).split(`,`).map(e=>e.trim()).filter(e=>c.includes(e))}function u(){let e=Array.from(new Set(l(i.SITE_THEMES)));return e.length>0?e:[s]}function d(e){let t=u();return e&&t.includes(e)?e:t[0]}function f(){let e=u(),t=e[0]??s;return`
(() => {
  try {
    const themes = ${JSON.stringify(e)}
    const storedTheme = window.localStorage.getItem('retro-games-theme')
    document.documentElement.dataset.theme = themes.includes(storedTheme)
      ? storedTheme
      : ${JSON.stringify(t)}
  } catch {
    document.documentElement.dataset.theme = ${JSON.stringify(t)}
  }
})()
`}export{o as i,u as n,d as r,f as t};