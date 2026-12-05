import { useUiStore } from './ui';

it('registerVisit incrementa el contador', () => {
  const before = useUiStore.getState().visits;
  useUiStore.getState().registerVisit();
  expect(useUiStore.getState().visits).toBe(before + 1);
});
