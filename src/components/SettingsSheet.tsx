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
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Настройки</SheetTitle>
          <SheetDescription className="sr-only">Счета и категории</SheetDescription>
        </SheetHeader>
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
