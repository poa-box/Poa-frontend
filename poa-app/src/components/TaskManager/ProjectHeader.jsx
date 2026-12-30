import { useEffect, useState } from 'react';
import { TaskDialogContext as DialogContext, TaskDialogLoading as ProjectDialogLoading } from '@/components/TaskManager/taskDialogLoading';
import dynamic from 'next/dynamic';
/**
 * ProjectHeader
 * Header bar showing project name with sidebar toggle and project info
 */

import {
  IconButton,
  Tooltip,
  useDisclosure,
} from '@chakra-ui/react';
import { InfoIcon } from '@chakra-ui/icons';
import TaskViewHeader from '@/components/TaskManager/TaskViewHeader';
import { useDataBaseContext } from '@/context/dataBaseContext';
import { usePOContext } from '@/context/POContext';
import { useProjectContext } from '@/context/ProjectContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
const EditBudgetModal = dynamic(() => import('@/components/TaskManager/EditBudgetModal'), { loading: ProjectDialogLoading });
const ProjectInfoModal = dynamic(() => import('@/components/TaskManager/ProjectInfoModal'), { loading: ProjectDialogLoading });
import ViewSwitcher from './ViewSwitcher';

const ProjectHeader = ({ projectName, sidebarVisible, toggleSidebar }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const { isOpen: isBudgetOpen, onOpen: onBudgetOpen, onClose: onBudgetClose } = useDisclosure();
  const [budgetMounted, setBudgetMounted] = useState(false);
  useEffect(() => { if (isBudgetOpen) setBudgetMounted(true); }, [isBudgetOpen]);
  const { selectedProject } = useDataBaseContext();
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext() || {};
  const { getTaskActions } = useProjectContext();
  const canEditBudget = getTaskActions(null, selectedProject).budget.state === 'allowed';

  return (
    <>
      <TaskViewHeader title={projectName} sidebarVisible={sidebarVisible} toggleSidebar={toggleSidebar}
        info={(
          <Tooltip label="View project info" placement="right" hasArrow>
            <IconButton aria-label="View project info" icon={<InfoIcon />} size="sm"
              variant="ghost" color="var(--commons-muted)" onClick={onOpen} />
          </Tooltip>
        )}>
        <ViewSwitcher isMobile={false} />
      </TaskViewHeader>

      {/* Mounted only when open so useOrgStructure's query is deferred until first use */}
      <DialogContext.Provider value={{ isOpen, onClose, title: 'Project details' }}>
      {isOpen && (
        <ProjectInfoModal
          isOpen={isOpen}
          onClose={onClose}
          project={selectedProject}
          projectName={projectName}
          tokenLabel={tokenLabel}
          canEditBudget={canEditBudget}
          onEditBudget={() => {
            onClose();
            onBudgetOpen();
          }}
        />
      )}
      </DialogContext.Provider>

      <DialogContext.Provider value={{ isOpen: isBudgetOpen, onClose: onBudgetClose, title: 'Edit budget' }}>
      {(isBudgetOpen || budgetMounted) && <EditBudgetModal
        isOpen={isBudgetOpen}
        onClose={onBudgetClose}
        project={selectedProject}
      />}
      </DialogContext.Provider>
    </>
  );
};

export default ProjectHeader;
