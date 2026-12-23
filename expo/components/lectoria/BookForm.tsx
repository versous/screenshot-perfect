import { Platform, TextInput, View } from "react-native";

import { useI18n } from "@/lib/i18n";
import type { BookEdit } from "@/lib/library";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { T } from "./T";

export type BookFormValues = { title: string; author: string; category: string; description: string };

export const formValues = (b: { title: string; author: string | null; category: string | null; description: string | null }): BookFormValues => ({
  title: b.title,
  author: b.author ?? "",
  category: b.category ?? "",
  description: b.description ?? "",
});

/** What gets stored: only the title is required; an empty field is stored as missing. */
export function formResult(v: BookFormValues): BookEdit | null {
  const title = v.title.trim();
  if (!title) return null;
  return { title, author: v.author.trim() || null, category: v.category.trim() || null, description: v.description.trim() || null };
}

type Props = { values: BookFormValues; onChange: (values: BookFormValues) => void; showError?: boolean };

/** The fields of a book, used to check an import and to edit a book later. */
export function BookForm({ values, onChange, showError }: Props) {
  const { t } = useI18n();
  const c = useThemeColors();
  const missing = showError && !values.title.trim();
  const field = (key: keyof BookFormValues, label: string, optional: boolean, multiline = false) => (
    <View className="gap-inline">
      <T variant="strong">
        {label}
        {optional ? <T variant="caption">{`  ${t("form.optional")}`}</T> : null}
      </T>
      <TextInput
        value={values[key]}
        onChangeText={(text) => onChange({ ...values, [key]: text })}
        accessibilityLabel={label}
        placeholderTextColor={c.mutedForeground}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        className={cn(
          "rounded-control border-2 border-ink bg-card px-item font-sans text-[16px] text-foreground",
          multiline ? "min-h-[120px] py-stack" : "min-h-[50px]",
          key === "title" && missing && "border-destructive",
        )}
        style={Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : undefined}
      />
      {key === "title" && missing ? (
        <T variant="caption" className="text-destructive">
          {t("form.titleRequired")}
        </T>
      ) : null}
    </View>
  );
  return (
    <View className="gap-item">
      {field("title", t("form.title"), false)}
      {field("author", t("form.author"), true)}
      {field("category", t("form.category"), true)}
      {field("description", t("form.description"), true, true)}
    </View>
  );
}
