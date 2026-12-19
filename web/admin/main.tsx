import {createElement} from 'react'
import {createRoot} from 'react-dom/client'
import {Admin} from './Admin'

createRoot(document.getElementById('app')!).render(createElement(Admin))
