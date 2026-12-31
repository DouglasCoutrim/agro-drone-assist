// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminMobileCard, AdminMobileList } from './AdminMobileCards';

describe('AdminMobileCards', () => {
  afterEach(cleanup);
  it('mostra título, campos e ação com alvo tocável', () => {
    const onClick = vi.fn();
    render(
      <AdminMobileList label="Empresas em cartões" emptyMessage="Nenhuma empresa" isEmpty={false}>
        <AdminMobileCard
          title="Assistência Exemplo"
          subtitle="exemplo"
          badge={<span>Ativa</span>}
          fields={[
            { label: 'Plano', value: 'Profissional' },
            { label: 'Mensalidade', value: 'R$ 99,90' },
          ]}
          onClick={onClick}
          ariaLabel="Ver detalhes de Assistência Exemplo"
        />
      </AdminMobileList>,
    );

    expect(screen.getByLabelText('Empresas em cartões')).toBeTruthy();
    expect(screen.getByText('Assistência Exemplo')).toBeTruthy();
    expect(screen.getByText('Plano')).toBeTruthy();
    expect(screen.getByText('R$ 99,90')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Ver detalhes de Assistência Exemplo'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('mostra estado vazio em português', () => {
    render(
      <AdminMobileList label="Faturas em cartões" emptyMessage="Nenhuma fatura encontrada" isEmpty>
        <span>oculto</span>
      </AdminMobileList>,
    );
    expect(screen.getByText('Nenhuma fatura encontrada')).toBeTruthy();
  });
});
