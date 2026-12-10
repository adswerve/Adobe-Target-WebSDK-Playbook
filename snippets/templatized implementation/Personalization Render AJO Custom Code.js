// Render AJO custom content channels safely without executing untrusted scripts.
// Security guidance:
// - Never recreate or execute <script> tags from remote proposition payloads (DOM XSS risk).
// - Prefer rendering plain text with `textContent` when HTML is not required.
// - When HTML markup is required, load DOMPurify (`window.DOMPurify`) and enforce a strict CSP.
const sanitizeHtmlToFragment = function(html) {
    if (typeof window !== 'undefined' && window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
        return window.DOMPurify.sanitize(html, {
            RETURN_DOM_FRAGMENT: true,
            FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
            FORBID_ATTR: ['srcdoc']
        });
    }

    // Fallback when DOMPurify is unavailable: parse in an inert document and strip active content.
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const blockedTags = 'script, iframe, object, embed, form, base, meta, link, style, template, svg, math';
    parsed.body.querySelectorAll(blockedTags).forEach(node => node.remove());

    const urlAttrs = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);
    const allowedSchemes = /^(https?:|mailto:|tel:|\/|#)/i;

    parsed.body.querySelectorAll('*').forEach(el => {
        Array.from(el.attributes).forEach(attr => {
            const name = attr.name.toLowerCase();
            const value = attr.value.trim();
            if (name.startsWith('on') || name === 'srcdoc') {
                el.removeAttribute(attr.name);
            } else if (urlAttrs.has(name) && value && !allowedSchemes.test(value)) {
                el.removeAttribute(attr.name);
            }
        });
    });

    const fragment = document.createDocumentFragment();
    while (parsed.body.firstChild) {
        fragment.appendChild(document.importNode(parsed.body.firstChild, true));
    }
    return fragment;
};

const renderAjoCustomCode = function(propositions){
    const personalizationSurfaces = _satellite.getVar('Personalization Surfaces')

    try {
        let renderedPropositionsDetails = []
        propositions.forEach(proposition => {
            const isWebChannel = proposition.scope == 'web://' + window.location.host + window.location.pathname
            if( proposition.scopeDetails?.decisionProvider == 'AJO' && !isWebChannel ){
                const surfaceName = proposition.scope.replace('web://' + window.location.host + window.location.pathname, '')
                proposition.items.forEach(item => {
                    if(item.data?.content?.length > 0 && typeof item.data?.content == 'string'){
                        const content = item.data.content;
                        let selector = null;
                        // Require an explicit target container selector (never inject markup into <head>)
                        if(personalizationSurfaces && Object.prototype.hasOwnProperty.call(personalizationSurfaces, 'meta')){
                            selector = personalizationSurfaces.meta[surfaceName]?.selector || null;
                        }

                        if(!selector || selector.trim().toLowerCase() === 'head'){
                            _satellite.logger.error('Skipping ' + surfaceName + ': an explicit non-head container selector is required for safe rendering')
                            return;
                        }

                        const container = document.querySelector(selector);
                        if(container){
                            const sanitizedFragment = sanitizeHtmlToFragment(content);
                            container.textContent = '';
                            container.appendChild(sanitizedFragment);
                        }
                        else{
                            _satellite.logger.error('Error rendering ' + surfaceName + ', element for selector ' + selector + ' does not exist')
                        }
                    }
                })
                proposition.renderAttempted = true
                renderedPropositionsDetails.push({
                    id: proposition.id,
                    scope: proposition.scope,
                    scopeDetails: proposition.scopeDetails
                })
            }
        });
        alloy("sendEvent", {
            xdm: {
                eventType: "decisioning.propositionDisplay",
                _experience: {
                    decisioning: {
                        propositions: renderedPropositionsDetails,
                        propositionEventType: {
                            display: 1
                        }
                    },
                },
            },
        });
        
    } catch (error) {
        _satellite.logger.error('Error with Personalization Render AJO Custom Code', error)
    }
    

}
    
return renderAjoCustomCode
