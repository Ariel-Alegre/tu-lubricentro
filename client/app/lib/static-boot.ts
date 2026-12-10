// Available in the initial document, before route chunks or hydration run.
export const staticBootStyles = `
.static-app-boot{display:none}
.static-app-shell[data-route-pending]>.static-app-content{display:none!important}
.static-app-shell[data-route-pending]>.static-app-boot{display:flex;min-height:100dvh;background:#f3f7fb;overflow:hidden}
.static-boot-sidebar{display:none;width:230px;flex-shrink:0;background:#fff;border-right:1px solid #e3ebf3;padding:28px 20px;box-sizing:border-box}
.static-app-shell[data-boot-view="panel"] .static-boot-sidebar{display:block}
.static-boot-main{flex:1;min-width:0}
.static-boot-bar{height:68px;background:#fff;border-bottom:1px solid #e6edf4}
.static-app-shell[data-boot-view="panel"] .static-boot-bar{background:#155fa0}
.static-boot-content{max-width:1200px;margin:auto;padding:40px;box-sizing:border-box}
.static-boot-shape{display:block;background:#e5edf5;border-radius:7px;height:12px;margin:22px 0;width:80%}
.static-boot-heading{height:25px;max-width:350px;margin:0 0 30px}
.static-boot-card{height:130px;padding:24px;margin-bottom:24px;border:1px solid #e5edf5;border-radius:12px;background:#fff;box-sizing:border-box}
.static-boot-card:last-child{height:240px}
@media(max-width:760px){.static-app-shell[data-boot-view="panel"] .static-boot-sidebar{display:none}.static-boot-content{padding:28px 20px}}
`;

export const staticBootScript = `(()=>{var shell=document.currentScript&&document.currentScript.parentElement;if(!shell)return;var path=location.pathname.replace(/\\/$/,'')||'/';var initial=(shell.getAttribute('data-initial-path')||'').replace(/\\/$/,'')||'/';if(path!==initial){shell.setAttribute('data-route-pending','');shell.setAttribute('data-boot-view',/^\\/(?:[^/]+\\/)?admin(?:\\/|$)/.test(path)?'panel':'site')}})();`;
