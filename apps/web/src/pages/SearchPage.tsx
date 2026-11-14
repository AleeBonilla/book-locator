import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { MapCanvas, type Insets, type MapHighlight } from '../components/MapCanvas.tsx';
import { SearchResults } from '../components/SearchResults.tsx';
import { SiteHeader } from '../components/SiteHeader.tsx';
import { ApiError, type SearchResponse } from '../lib/api-types.ts';
import { routeFromEntrance } from '../lib/entrance-route.ts';
import { flatPlanSvg } from '../lib/plan-2d.ts';
import { planGeometry } from '../lib/plan-geometry.ts';
import { fetchMap, fetchStructure, search } from '../lib/search.ts';
import { sanitizeMap } from '../lib/sanitize-map.ts';
import './SearchPage.css';

type SearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; response: SearchResponse }
  | { status: 'invalid'; reason: string }
  | { status: 'unavailable' };

// Respuesta de una búsqueda, con la búsqueda a la que corresponde.
type Answer = SearchState & { request: string };

// Código de la vista 3D: se descarga aparte, solo si la vista se puede usar.
type Modules3D = [typeof import('../components/Map3D.tsx'), typeof import('../components/ShelfUnit3D.tsx')];

type MapState = { status: 'loading' } | { status: 'ready'; svg: string } | { status: 'unavailable' };

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [code, setCode] = useState(params.get('codigo') ?? '');
  const [answer, setAnswer] = useState<Answer | null>(null);
  // Sube al volver a buscar el mismo código, para repetir la búsqueda.
  const [attempt, setAttempt] = useState(0);
  const [map, setMap] = useState<MapState>({ status: 'loading' });
  const [focusKey, setFocusKey] = useState(0);
  const [insets, setInsets] = useState<Insets>({ left: 0, bottom: 0 });
  const panel = useRef<HTMLDivElement>(null);
  const [structure, setStructure] = useState<Record<string, number> | null>(null);
  const [modules, setModules] = useState<Modules3D | null>(null);
  // La vista 3D falló (no cargó, no hay WebGL o se perdió el contexto): queda el 2D.
  const [broken, setBroken] = useState(false);

  // La vista 3D se puede ofrecer salvo que esté apagada o el usuario use colores forzados.
  const [offered] = useState(() => import.meta.env.VITE_VISTA_3D !== 'off' && !matchMedia('(forced-colors: active)').matches);
  const want2D = params.get('vista') === '2d';

  useEffect(() => {
    fetchMap().then(
      (svg) => setMap({ status: 'ready', svg: sanitizeMap(svg) }),
      () => setMap({ status: 'unavailable' }),
    );
  }, []);

  // Con ?vista=2d no se descarga three.js: se pide al pasar a 3D.
  const load3D = offered && !want2D;
  useEffect(() => {
    // Al volver de 2D a 3D ya está todo cargado: no se pide otra vez.
    if (!load3D || (modules && structure)) return;
    let cancelled = false;
    // Si un trozo no carga, se queda el 2D en vez de dejar la página en blanco.
    Promise.all([import('../components/Map3D.tsx'), import('../components/ShelfUnit3D.tsx'), fetchStructure()]).then(
      ([map3D, shelf3D, { shelves }]) => {
        if (cancelled) return;
        setModules([map3D, shelf3D]);
        setStructure(shelves);
      },
      () => {
        if (!cancelled) setBroken(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load3D, modules, structure]);

  const footprints = useMemo(() => (map.status === 'ready' ? planGeometry(map.svg) : null), [map]);
  const can3D = offered && footprints !== null && !broken;
  const view3D = can3D && !want2D && modules && structure && footprints ? { Map3D: modules[0].Map3D, ShelfUnit3D: modules[1].ShelfUnit3D, footprints, structure } : null;
  const is3D = view3D !== null;
  const markBroken = useCallback(() => setBroken(true), []);

  // Zona del plano que tapa el panel: a la izquierda en escritorio, abajo en
  // celular. El plano encuadra los resultados en el resto. Se mide en el
  // momento (measureInsets) y, además, se guarda para ubicar los controles.
  const measureInsets = useCallback((): Insets => {
    const el = panel.current;
    if (!el) return { left: 0, bottom: 0 };
    const parent = el.parentElement!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    // En celular el panel va debajo del plano y no lo tapa.
    return matchMedia('(max-width: 719px)').matches ? { left: 0, bottom: 0 } : { left: box.right - parent.left + 16, bottom: 0 };
  }, []);

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const measure = () => setInsets(measureInsets());
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(el.parentElement!);
    return () => observer.disconnect();
  }, [measureInsets]);

  // El código viaja en la dirección (?codigo=…), así una búsqueda se
  // puede compartir o recargar. Si cambia la dirección (atrás, adelante, un
  // ejemplo), el campo toma el nuevo valor durante el render.
  const query = params.get('codigo') ?? '';
  const [shownQuery, setShownQuery] = useState(query);
  if (query !== shownQuery) {
    setShownQuery(query);
    setCode(query);
  }

  // El estado se deriva: si la última respuesta no corresponde a la búsqueda
  // actual, todavía se está buscando.
  const request = `${query.trim()}#${attempt}`;
  const state: SearchState = !query.trim()
    ? { status: 'idle' }
    : answer?.request === request
      ? answer
      : { status: 'loading' };

  useEffect(() => {
    const value = query.trim();
    if (!value) return;
    let current = true;
    const settle = (next: SearchState) => {
      if (current) setAnswer({ ...next, request: `${value}#${attempt}` });
    };
    search(value).then(
      (response) => {
        settle({ status: 'done', response });
        if (current) setFocusKey((key) => key + 1);
      },
      (error) =>
        settle(
          error instanceof ApiError && error.status === 422
            ? { status: 'invalid', reason: error.details?.[0]?.message ?? error.message }
            : { status: 'unavailable' },
        ),
    );
    // Una búsqueda más nueva descarta la respuesta de esta.
    return () => {
      current = false;
    };
  }, [query, attempt]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (code.trim() === query.trim()) {
      setAttempt((value) => value + 1);
      return;
    }
    const next = new URLSearchParams(params);
    next.set('codigo', code.trim());
    setParams(next);
  };

  const response = state.status === 'done' ? state.response : null;
  const highlights = useMemo<MapHighlight[]>(() => {
    if (!response) return [];
    // Por figura: sus anaqueles marcados, separados por tipo. Si un mueble sale
    // como encontrado y como vecino, gana el encontrado.
    const byCode = new Map<string, Record<'found' | 'neighbor', Set<number>>>();
    for (const result of response.results) {
      const code = result.highlight_code;
      if (!code) continue;
      const sets = byCode.get(code) ?? { found: new Set<number>(), neighbor: new Set<number>() };
      byCode.set(code, sets);
      const set = sets[result.relation === 'contains' ? 'found' : 'neighbor'];
      // La escena dibuja un anaquel por hijo directo de la figura: solo cuando
      // el resultado queda un nivel bajo ella ese nivel es el anaquel; si no,
      // se marca el mueble entero (sin anaqueles) en vez de uno equivocado.
      const shelf = result.below_highlight.length === 1 ? result.below_highlight[0] : undefined;
      // 0 solo deja constancia de que el mueble salió, aunque sin anaquel.
      set.add(shelf ? shelf.position : 0);
    }
    return [...byCode].map(([code, sets]): MapHighlight => {
      const kind = sets.found.size > 0 ? 'found' : 'neighbor';
      return { code, kind, shelves: [...sets[kind]].filter((position) => position > 0).sort((a, b) => a - b) };
    });
  }, [response]);

  // El plano 2D es un dibujo, sin WebGL: sirve en cualquier navegador. Usa los
  // colores y el mobiliario de la vista 3D, y lleva el camino al resultado. Si
  // el plano no se pudo convertir (o el 3D está apagado), queda el original.
  // Pasa por sanitizeMap como todo lo que se inserta en la página.
  const flatSvg = useMemo(() => {
    if (is3D || !offered || !footprints) return null;
    const found = highlights.find((h) => h.kind === 'found')?.code;
    return sanitizeMap(flatPlanSvg(footprints, routeFromEntrance(footprints, found)));
  }, [is3D, offered, footprints, highlights]);

  const invalid = state.status === 'invalid';

  // Cambia entre 2D y 3D con ?vista=2d, conservando el código. Al cambiar de
  // vista los controles se vuelven a montar: el foco vuelve al botón.
  const switchButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (refocus.current) switchButton.current?.focus();
    refocus.current = false;
  }, [is3D]);
  const toggleView = () => {
    const next = new URLSearchParams(params);
    if (want2D) next.delete('vista');
    else next.set('vista', '2d');
    refocus.current = true;
    setParams(next, { replace: true });
  };
  // Solo con la vista 3D a la vista, o si el lector eligió 2D: mientras carga three.js
  // el botón diría "2D" sin hacer nada visible.
  const viewSwitch = can3D && (is3D || want2D) && (
    <button
      ref={switchButton}
      type="button"
      className="lienzo-boton lienzo-boton-texto"
      aria-label={want2D ? 'Cambiar a la vista 3D' : 'Cambiar a la vista 2D'}
      onClick={toggleView}
    >
      {want2D ? '3D' : '2D'}
    </button>
  );

  return (
    <div className="busqueda">
      <SiteHeader />
      <main className="busqueda-principal" style={{ '--lienzo-inferior': `${insets.bottom}px` } as CSSProperties}>
        <div className="busqueda-mapa">
          {map.status === 'ready' &&
            (view3D ? (
              <view3D.Map3D
                footprints={view3D.footprints}
                shelfCounts={view3D.structure}
                highlights={highlights}
                getInsets={measureInsets}
                focusKey={focusKey}
                onFallback={markBroken}
              >
                {viewSwitch}
              </view3D.Map3D>
            ) : (
              <MapCanvas svg={flatSvg ?? map.svg} highlights={highlights} getInsets={measureInsets} focusKey={focusKey}>
                {viewSwitch}
              </MapCanvas>
            ))}
          {map.status === 'loading' && <div className="busqueda-cargando" aria-hidden="true" />}
        </div>

        <div ref={panel} className={state.status === 'done' ? 'panel con-resultado' : 'panel'}>
          <h1 className="titulo panel-titulo">¿Dónde está su libro?</h1>

          {state.status === 'unavailable' || map.status === 'unavailable' ? (
            <div className="aviso" role="status">
              <p className="aviso-titulo">La búsqueda no está disponible en este momento.</p>
              <p>Consulte en el mostrador de la biblioteca.</p>
            </div>
          ) : (
            <form className="formulario" onSubmit={submit} role="search">
              <label htmlFor="codigo" className="campo-etiqueta">
                Código de clasificación
              </label>
              <div className="formulario-fila">
                <input
                  id="codigo"
                  className={invalid ? 'campo campo-error' : 'campo'}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="001.42 H557m4"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? 'codigo-error' : state.status === 'idle' ? 'codigo-ayuda' : undefined}
                  enterKeyHint="search"
                />
                <button type="submit" className="boton-principal" disabled={state.status === 'loading'}>
                  {state.status === 'loading' ? 'Buscando…' : 'Buscar'}
                </button>
              </div>
              {invalid ? (
                <p id="codigo-error" className="campo-mensaje-error">
                  No se reconoce ese código de clasificación. Escríbalo como aparece en el catálogo, por ejemplo 001.42 H557m4.
                </p>
              ) : (
                state.status === 'idle' && (
                  <p id="codigo-ayuda" className="campo-ayuda">
                    Cópielo del catálogo, tal como aparece en el registro del libro.
                  </p>
                )
              )}
            </form>
          )}

          <div aria-live="polite">
            {state.status === 'done' && <SearchResults response={state.response} Diagram={view3D?.ShelfUnit3D} />}
          </div>
        </div>
      </main>
    </div>
  );
}
