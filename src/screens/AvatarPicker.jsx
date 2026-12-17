import {defaultAvatar, readerAvatar, readerAvatars} from "../readerAvatars.js";

const options = [defaultAvatar, ...readerAvatars];

export default function AvatarPicker({value, disabled, onChange}) {
  const selected = readerAvatar(value);
  return <fieldset disabled={disabled}>
    <legend>Avatar</legend>
    <div style={{display: "flex", flexWrap: "wrap", gap: 8}}>
      {options.map(option => <label key={option.id || "default"} className="chip">
        <input
          type="radio"
          name="avatar"
          checked={selected === option}
          onChange={() => onChange(option.id ?? null)}
        /> <span aria-hidden="true">{option.symbol}</span> {option.label}
      </label>)}
    </div>
  </fieldset>;
}
