export const defaultAvatar = {symbol: "☺", label: "Predeterminado"};

export const readerAvatars = [
  {id: 1, symbol: "📚", label: "Libros"},
  {id: 2, symbol: "🦉", label: "Búho"},
  {id: 3, symbol: "🦊", label: "Zorro"},
  {id: 4, symbol: "🐈", label: "Gato"},
  {id: 5, symbol: "🌙", label: "Luna"},
  {id: 6, symbol: "☕", label: "Café"}
];

export function readerAvatar(avatarId) {
  return readerAvatars.find(avatar => avatar.id === Number(avatarId)) || defaultAvatar;
}
