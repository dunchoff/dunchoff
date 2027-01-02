// Товари Black Market. Назви, ціни й секунди мають збігатися з панеллю програми та нагородами на Twitch.
const GOODS = [
  { id: 'bees', name: 'Рій', price: 150, seconds: 30, text: 'Пухнасті бджоли літають просто перед носом.' },
  { id: 'ducks', name: 'Качки', price: 150, seconds: 30, text: 'Три ряди качечок пливуть по хвилях через увесь екран.' },
  { id: 'dirt', name: 'Бруд', price: 200, seconds: 30, text: 'Мокрі ляпаси прилітають в екран і повільно стікають.' },
  { id: 'cat', name: 'Кіт', price: 200, seconds: 30, text: 'Сідає перед грою, стежить очима й б\'є лапою по екрану.' },
  { id: 'fog', name: 'Туман', price: 250, seconds: 20, text: 'Густі клуби закривають усе, крім клаптика посередині.' },
  { id: 'frost', name: 'Мороз', price: 250, seconds: 30, text: 'Крига наростає від країв, і видно дедалі менше.' },
  { id: 'glass', name: 'Розбите скло', price: 300, seconds: 30, text: 'Три удари, і далі я граю крізь тріщини.' },
  { id: 'jail', name: 'За ґратами', price: 300, seconds: 25, text: 'Іржаві прути й замок. Граю, як ув\'язнений.' },
  { id: 'hud', name: 'Заклеєний HUD', price: 350, seconds: 30, text: 'Картон на скотчі закриває кути: ні мапи, ні здоров\'я.' },
  { id: 'ads', name: 'Реклама', price: 350, seconds: 25, text: 'Вікна вискакують одне за одним, а хрестик тікає.' },
  { id: 'blink', name: 'Сонні очі', price: 400, seconds: 20, text: 'Важкі повіки злипаються в найгірший момент.' },
  { id: 'keyhole', name: 'Замкова щілина', price: 500, seconds: 15, text: 'Від усієї гри лишається одна маленька дірка в дверях.' },
];

document.querySelector('#goods-list').append(...GOODS.map(({ id, name, price, seconds, text }) => {
  const item = node('li', 'bm-good');
  const image = node('img');
  Object.assign(image, { src: `../assets/images/black-market/${id}.webp`, alt: '', width: 720, height: 405, loading: 'lazy' });
  const facts = node('p', 'bm-facts');
  facts.append(node('b', '', pointsText(price)), node('span', '', `${seconds} с`));
  item.append(image, node('h3', '', name), node('p', 'bm-about', text), facts);
  return item;
}));
