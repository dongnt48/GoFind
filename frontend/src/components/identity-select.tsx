import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { currentIdentity, evaluationOwners, selectIdentity } from '../api';

export function IdentitySelect() {
  const client = useQueryClient();
  const identity = useQuery({
    queryKey: ['evaluation-identity'],
    queryFn: currentIdentity,
    refetchOnMount: false,
  });
  const owners = useQuery({ queryKey: ['evaluation-owners'], queryFn: evaluationOwners });
  const switching = useIsMutating({ mutationKey: ['evaluation-identity'] }) > 0;
  const mutation = useMutation({
    mutationKey: ['evaluation-identity'],
    mutationFn: selectIdentity,
    async onMutate() {
      await client.cancelQueries({ queryKey: ['evaluation-identity'] });
      await client.cancelQueries({ queryKey: ['dataset-record'] });
      await client.cancelQueries({ queryKey: ['dataset-records'] });
      await client.cancelQueries({ queryKey: ['conversations'] });
      await client.cancelQueries({ queryKey: ['conversation'] });
      await client.cancelQueries({ queryKey: ['search-brief'] });
      await client.cancelQueries({ queryKey: ['confirmations'] });
    },
    onSuccess(value) {
      client.setQueryData(['evaluation-identity'], value);
      client.removeQueries({ queryKey: ['dataset-record'], type: 'inactive' });
      client.removeQueries({ queryKey: ['dataset-records'], type: 'inactive' });
      client.removeQueries({ queryKey: ['conversations'], type: 'inactive' });
      client.removeQueries({ queryKey: ['conversation'], type: 'inactive' });
      client.removeQueries({ queryKey: ['search-brief'], type: 'inactive' });
      client.removeQueries({ queryKey: ['confirmations'], type: 'inactive' });
    },
    async onError() {
      await client.invalidateQueries({ queryKey: ['evaluation-identity'] });
      await client.invalidateQueries({ queryKey: ['dataset-record'] });
    },
  });

  const viewer = identity.data;
  const value = viewer?.role === 'owner' ? 'owner:' + viewer.owner_id : viewer?.role ?? 'renter';

  function change(next: string) {
    if (switching || next === value) return;
    if (next === 'guest' || next === 'renter') {
      mutation.mutate({ role: next });
    } else if (next.startsWith('owner:')) {
      mutation.mutate({ role: 'owner', owner_id: next.slice('owner:'.length) });
    }
  }

  return (
    <div className="header-identity">
      <UserRound size={17} aria-hidden="true" />
      <select
        aria-label="Chọn người dùng và vai trò"
        value={value}
        disabled={!viewer || switching}
        onChange={(event) => change(event.target.value)}
      >
        <option value="renter">Người dùng · Renter</option>
        <option value="guest">Khách · Guest</option>
        {owners.data?.map(({ id, name }) => (
          <option key={id} value={'owner:' + id}>
            Chủ nhà · {name} ({id})
          </option>
        ))}
      </select>
      {mutation.isError && <p className="header-identity-error" role="alert">{mutation.error.message}</p>}
      {owners.isError && !mutation.isError && <button className="header-identity-retry" onClick={() => owners.refetch()}>Tải lại</button>}
    </div>
  );
}
