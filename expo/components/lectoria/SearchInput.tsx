import { SearchField } from "./Controls";

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  onSubmit?: () => void;
};

export function SearchInput(props: Props) {
  return <SearchField {...props} />;
}
