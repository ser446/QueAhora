import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const ALIAS_RE = /^[A-Za-z0-9._-]{3,30}$/;

export default function Register({ go, toast }) {
  const [f, setF] = useState({
    nombre: "", apellido: "", alias: "",
    paisId: "", provId: "", locId: "",
    email: "", pass: "", pass2: "",
  });
  const [paises, setPaises] = useState([]);
  const [provs, setProvs] = useState([]);
  const [locs, setLocs] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const errUbic = () => setErr("No pudimos cargar las ubicaciones. Probá de nuevo en un rato.");

  // Países (y Argentina preseleccionada)
  useEffect(() => {
    supabase.from("paises").select("id,nombre").order("nombre").then(({ data, error }) => {
      if (error) { console.error(error); return errUbic(); }
      setPaises(data || []);
      const ar = (data || []).find((p) => p.nombre === "Argentina");
      if (ar) setF((x) => ({ ...x, paisId: String(ar.id) }));
    });
  }, []);

  // Provincias del país elegido
  useEffect(() => {
    setProvs([]);
    if (!f.paisId) return;
    supabase.from("provincias").select("id,nombre").eq("pais_id", f.paisId).order("nombre")
      .then(({ data, error }) => { if (error) { console.error(error); return errUbic(); } setProvs(data || []); });
  }, [f.paisId]);

  // Localidades de la provincia elegida
  useEffect(() => {
    setLocs([]);
    if (!f.provId) return;
    supabase.from("localidades").select("id,nombre").eq("provincia_id", f.provId).order("nombre")
      .then(({ data, error }) => { if (error) { console.error(error); return errUbic(); } setLocs(data || []); });
  }, [f.provId]);

  const ok =
    f.nombre.trim() && f.apellido.trim() && f.alias.trim() &&
    f.paisId && f.provId && f.locId &&
    f.email.trim() && f.pass.length >= 8 && f.pass === f.pass2;

  const create = async () => {
    setErr("");
    const alias = f.alias.trim();
    if (!ALIAS_RE.test(alias))
      return setErr("El alias debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo.");

    setBusy(true);

    // 1) El alias es único (sin distinguir mayúsculas)
    const { data: libre, error: eAlias } = await supabase.rpc("alias_disponible", { p_alias: alias });
    if (eAlias) { console.error(eAlias); setBusy(false); return setErr("No pudimos verificar el alias. Probá de nuevo."); }
    if (libre === false) { setBusy(false); return setErr("Ese alias ya está en uso. Elegí otro."); }

    // 2) Los datos viajan como metadata: el trigger handle_new_user los copia a public.usuarios
    //    aunque el correo todavía no esté confirmado.
    const { data, error } = await supabase.auth.signUp({
      email: f.email.trim(),
      password: f.pass,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname,
        data: {
          nombre: f.nombre.trim(),
          apellido: f.apellido.trim(),
          alias,
          pais_id: Number(f.paisId),
          provincia_id: Number(f.provId),
          localidad_id: Number(f.locId),
        },
      },
    });
    setBusy(false);

    if (error) {
      console.error(error);
      const m = (error.message || "").toLowerCase();
      if (m.includes("already registered")) return setErr("Ya existe una cuenta con ese correo.");
      if (m.includes("password")) return setErr("La contraseña no cumple los requisitos. Probá con una más larga.");
      return setErr("No pudimos crear tu cuenta. Revisá los datos e intentá de nuevo.");
    }

    if (data.session) { toast("¡Bienvenido a QuéAhora?!"); go("home"); }
    else { toast("Cuenta creada. Revisá tu correo para confirmarla"); go("login"); }
  };

  const campo = (k, label, props = {}) => (
    <>
      <div className="label">{label}</div>
      <input className="field" aria-label={label} value={f[k]} onChange={set(k)} {...props} />
    </>
  );

  const lista = (label, value, onChange, items, vacio, disabled) => (
    <>
      <div className="label">{label}</div>
      <select className="field" aria-label={label} value={value} onChange={onChange} disabled={disabled}>
        <option value="">{vacio}</option>
        {items.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
      </select>
    </>
  );

  return (
    <>
      <p className="note">Completá tus datos para armar tu biblioteca, reseñar libros y sumar puntos.</p>

      {campo("nombre", "Nombre *", { autoComplete: "given-name" })}
      {campo("apellido", "Apellido *", { autoComplete: "family-name" })}
      {campo("alias", "Alias *", { placeholder: "Es tu nombre público en las reseñas", autoComplete: "nickname" })}

      {lista("País *", f.paisId, (e) => setF({ ...f, paisId: e.target.value, provId: "", locId: "" }),
        paises, "Elegí tu país", false)}
      {lista("Provincia *", f.provId, (e) => setF({ ...f, provId: e.target.value, locId: "" }),
        provs, "Elegí tu provincia", !f.paisId)}
      {lista("Localidad *", f.locId, set("locId"),
        locs, "Elegí tu localidad", !f.provId)}

      {campo("email", "Correo electrónico * (es tu usuario)", { type: "email", autoComplete: "email", placeholder: "nombre@ejemplo.com" })}
      {campo("pass", "Contraseña * (mínimo 8 caracteres)", { type: "password", autoComplete: "new-password" })}
      {campo("pass2", "Repetí la contraseña *", { type: "password", autoComplete: "new-password" })}

      {f.pass2 && f.pass !== f.pass2 && <p className="err" role="alert">Las contraseñas no coinciden.</p>}
      {err && <p className="err" role="alert">{err}</p>}

      <button className="btn" disabled={!ok || busy} onClick={create}>
        {busy ? "Creando cuenta…" : "Crear cuenta"}
      </button>

      <p className="note center">
        ¿Ya tenés cuenta? <button className="link" onClick={() => go("login")}>Ingresá</button>
      </p>
    </>
  );
}
