import { ExternalLink, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { spreadsheetUrl, useSpreadsheet } from '@/lib/spreadsheet'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AccountsPanel } from '@/components/AccountSettings'
import { CategoriesPanel } from '@/components/CategorySettings'

export type SettingsTab = 'accounts' | 'categories'

export function SettingsSheet({ open, onOpenChange, tab, onTabChange }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  tab: SettingsTab
  onTabChange: (t: SettingsTab) => void
}) {
  const { sheet, choose, choosing } = useSpreadsheet()
  const change = () => {
    onOpenChange(false)
    void choose().then((err) => { if (err) toast.error(err) })
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Настройки</SheetTitle>
          <SheetDescription className="sr-only">Таблица, счета и категории</SheetDescription>
        </SheetHeader>
        {sheet && (
          <div className="mx-5 mb-4 flex items-center gap-3 rounded-xl border p-3">
            <span className="bg-primary/12 text-primary grid size-9 shrink-0 place-items-center rounded-full">
              <FileSpreadsheet className="size-4" />
            </span>
            <a href={spreadsheetUrl(sheet.id)} target="_blank" rel="noreferrer" className="min-w-0 flex-1">
              <span className="text-muted-foreground block text-xs">Таблица</span>
              <span className="flex items-center gap-1 text-sm font-medium">
                <span className="truncate">{sheet.name || 'Без названия'}</span>
                <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
              </span>
            </a>
            <Button variant="outline" size="sm" disabled={choosing} onClick={change}>Сменить</Button>
          </div>
        )}
        <Tabs value={tab} onValueChange={(v) => onTabChange(v as SettingsTab)} className="px-5 pb-5">
          <TabsList>
            <TabsTrigger value="accounts">Счета</TabsTrigger>
            <TabsTrigger value="categories">Категории</TabsTrigger>
          </TabsList>
          <TabsContent value="accounts"><AccountsPanel /></TabsContent>
          <TabsContent value="categories"><CategoriesPanel /></TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}
