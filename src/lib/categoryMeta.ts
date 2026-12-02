import {
  Baby, BadgePercent, Banknote, Briefcase, Bus, Candy, Car, CircleDollarSign, CircleQuestionMark, Coffee, Coins,
  CreditCard, CupSoda, Dog, Dumbbell, Film, Gift, GraduationCap, HandCoins, HeartPulse, House, Landmark, type LucideIcon,
  PiggyBank, Plane, Receipt, Repeat, Scissors, Shirt, ShoppingCart, Smartphone, Sparkles, Tag, TrendingUp, Utensils, Wallet,
} from 'lucide-react'

export interface Meta { icon: LucideIcon; hue: number }

const RULES: [RegExp, LucideIcon, number][] = [
  [/нераспозн/i, CircleQuestionMark, 260],
  [/комисси/i, BadgePercent, 300],
  [/продукт|супермаркет|магазин/i, ShoppingCart, 145],
  [/готов|доставк/i, Utensils, 35],
  [/кафе|ресторан/i, Coffee, 25],
  [/чай|кофе|напит/i, CupSoda, 60],
  [/сладост|вредн/i, Candy, 340],
  [/такси|транспорт|метро|проезд/i, Bus, 210],
  [/машин|авто|бензин|топлив/i, Car, 230],
  [/дом|кварт|аренд|ремонт/i, House, 85],
  [/ежемесяч|коммунал|платеж/i, Receipt, 190],
  [/подписк/i, Repeat, 280],
  [/связь|телефон|интернет/i, Smartphone, 200],
  [/одежд|обув|аксессуар/i, Shirt, 320],
  [/красот|стрижк|парикмах/i, Scissors, 350],
  [/здоров|аптек|медиц|врач/i, HeartPulse, 5],
  [/фитнес|спорт|зал/i, Dumbbell, 15],
  [/образован|курс|учеб|книг/i, GraduationCap, 250],
  [/отдых|развлеч|кино|игр/i, Film, 300],
  [/путешеств|отпуск|билет/i, Plane, 220],
  [/подар/i, Gift, 0],
  [/дет|ребен/i, Baby, 50],
  [/живот|питом|кот|собак/i, Dog, 40],
  [/долг|займ|кредит/i, HandCoins, 20],
  [/вклад|копил|сбереж|подушк/i, PiggyBank, 160],
  [/зарплат|зп|аванс|оклад/i, Briefcase, 150],
  [/кэшбэк|кешбек|балл|плюс/i, Sparkles, 95],
  [/процент|дивиден|инвест/i, TrendingUp, 170],
  [/фриланс|подработ|доход/i, CircleDollarSign, 140],
  [/перевод/i, Coins, 220],
]

const cache = new Map<string, Meta>()

function hashHue(s: string) {
  let h = 0
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 360
}

export function categoryMeta(name: string): Meta {
  const hit = cache.get(name)
  if (hit) return hit
  const rule = RULES.find(([re]) => re.test(name))
  const meta = rule ? { icon: rule[1], hue: rule[2] } : { icon: Tag, hue: hashHue(name) }
  cache.set(name, meta)
  return meta
}

export function accountIcon(name: string): LucideIcon {
  if (/нал/i.test(name)) return Banknote
  if (/кред/i.test(name)) return CreditCard
  if (/сейв|подушк|вклад|копил|накоп/i.test(name)) return PiggyBank
  if (/брок|инвест/i.test(name)) return TrendingUp
  if (/балл|плюс/i.test(name)) return Sparkles
  if (/банк|сбер|тинь|альфа|втб/i.test(name)) return Landmark
  return Wallet
}
